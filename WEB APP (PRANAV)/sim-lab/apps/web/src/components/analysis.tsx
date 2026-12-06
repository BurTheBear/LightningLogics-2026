import { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { PARAM_BY_KEY, formatParam, paramsFor, type DesignFile, type MonteCarloSummary, type ParamDef } from '@lab/schema';
import { MC_ASSUMPTIONS, scoreDesign, type McRun, type SimResult } from '@lab/sim';
import { useLab } from '../lib/store';
import { Bars, LineChart, Metric, Panel, SourceBadge, Spinner, Empty, Confidence } from './ui';
import { fireTime } from '../three/trace';

export function MetricsGrid({ result, compare, keys }: { result: SimResult; compare?: SimResult | null; keys?: string[] }) {
  const ks = keys ?? ['range', 'targetError', 'lateral', 'launchSpeed', 'launchAngle', 'peakHeight', 'coverage', 'maxTilt', 'minSafetyFactor', 'efficiency', 'dragLoss', 'filamentGrams'];
  return (
    <div className="grid grid-cols-3 gap-x-4 gap-y-3">
      {ks.map((k) => (
        <Metric key={k} k={k} value={result.metrics[k]} compare={compare?.metrics[k]} />
      ))}
    </div>
  );
}

export function ScoreDial({ result, designId }: { result: SimResult; designId: string }) {
  const goals = useLab((s) => s.goals);
  const mc = useLab((s) => s.mc[designId]);
  const b = scoreDesign(result.metrics, goals, mc);
  const pct = Math.round(b.score * 100);
  const R = 26, C = 2 * Math.PI * R;
  return (
    <div className="flex items-center gap-3">
      <svg width="64" height="64" viewBox="0 0 64 64">
        <circle cx="32" cy="32" r={R} fill="none" stroke="#252a32" strokeWidth="6" />
        <motion.circle cx="32" cy="32" r={R} fill="none" stroke="#ff6a2b" strokeWidth="6" strokeLinecap="round" transform="rotate(-90 32 32)" strokeDasharray={C} initial={{ strokeDashoffset: C }} animate={{ strokeDashoffset: C * (1 - b.score) }} transition={{ type: 'spring', stiffness: 60, damping: 18 }} />
        <text x="32" y="37" textAnchor="middle" className="num" fontSize="16" fill="#e7e9ec">{pct}</text>
      </svg>
      <div className="grid grid-cols-2 gap-x-3 gap-y-0.5 text-[10.5px]">
        {Object.entries(b.parts).map(([k, v]) => (
          <span key={k} className="flex justify-between gap-2 text-mute">
            {k}
            <span className="num text-ink">{Math.round(v * 100)}</span>
          </span>
        ))}
        {b.violations.map((v) => (
          <span key={v} className="col-span-2 text-bad">✕ {v}</span>
        ))}
      </div>
    </div>
  );
}

export function ChecksList({ result }: { result: SimResult }) {
  const col = { pass: 'text-good', warn: 'text-warn', fail: 'text-bad', skipped: 'text-dim' } as const;
  const icon = { pass: '✓', warn: '!', fail: '✕', skipped: '–' } as const;
  return (
    <ul className="space-y-1.5">
      {result.checks.map((c) => (
        <li key={c.id} className="grid grid-cols-[1rem_1fr] gap-1.5 text-[11.5px]">
          <span className={`num ${col[c.status]}`}>{icon[c.status]}</span>
          <span>
            <span className="text-ink">{c.label}</span> <span className="text-mute">— {c.detail}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

export function StressTable({ result }: { result: SimResult }) {
  if (!result.stresses.length) return <Empty>No load-bearing parts recognised.</Empty>;
  const rows = [...result.stresses].sort((a, b) => a.safetyFactor - b.safetyFactor);
  return (
    <table className="w-full text-[11.5px]">
      <thead>
        <tr className="text-left text-[10px] uppercase tracking-wider text-dim">
          <th className="pb-1 font-normal">Part</th>
          <th className="pb-1 font-normal">Mode</th>
          <th className="pb-1 text-right font-normal">Peak</th>
          <th className="pb-1 text-right font-normal">Allow.</th>
          <th className="pb-1 text-right font-normal">SF</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((s) => (
          <tr key={s.partId + s.mode} className="border-t border-line/60">
            <td className="py-1 text-ink">{s.name}</td>
            <td className="py-1 text-mute">{s.mode}</td>
            <td className="num py-1 text-right text-mute">{(s.stress / 1e6).toFixed(1)} MPa</td>
            <td className="num py-1 text-right text-mute">{(s.allowable / 1e6).toFixed(0)} MPa</td>
            <td className={`num py-1 text-right ${s.safetyFactor < 1 ? 'text-bad' : s.safetyFactor < 1.5 ? 'text-warn' : 'text-good'}`}>{s.safetyFactor.toFixed(2)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function EnergyChart({ result, height = 150 }: { result: SimResult; height?: number }) {
  const t = useLab((s) => s.playback.t);
  const setPlayback = useLab((s) => s.setPlayback);
  const tr = result.trace;
  if (!tr) return <Empty>No trace recorded.</Empty>;
  const c = tr.channels;
  const ft = fireTime(result);
  const end = result.events.find((e) => e.kind === 'payload-land')?.t ?? (tr.frames - 1) * tr.dt;
  return (
    <LineChart
      height={height}
      xLabel="time (s)"
      yLabel="J"
      cursor={t}
      onScrub={(x) => setPlayback({ t: Math.max(0, x), playing: false })}
      xRange={[Math.max(0, ft - 0.1), Math.min((tr.frames - 1) * tr.dt, end + 0.1)]}
      series={[
        { name: 'kinetic', x: c.t!, y: c.ke!, color: '#ff6a2b' },
        { name: 'potential', x: c.t!, y: c.pe!, color: '#6cb6ff' },
        { name: 'elastic', x: c.t!, y: c.elastic!, color: '#b69cff' },
        { name: 'input − losses', x: c.t!, y: Float32Array.from(c.input!, (v, i) => v - c.losses![i]!), color: '#5b626d', dashed: true },
        { name: 'ledger residual', x: c.t!, y: c.residual!, color: '#ff4d5e', width: 1.2 },
      ]}
      markers={eventMarkers(result)}
    />
  );
}

export function ChannelChart({ result, channels, height = 130, yLabel, scale = 1, colors = ['#ff6a2b', '#6cb6ff', '#b69cff', '#43d08a'], names }: { result: SimResult; channels: string[]; height?: number; yLabel?: string; scale?: number; colors?: string[]; names?: string[] }) {
  const t = useLab((s) => s.playback.t);
  const setPlayback = useLab((s) => s.setPlayback);
  const tr = result.trace;
  if (!tr) return <Empty>No trace.</Empty>;
  return (
    <LineChart
      height={height}
      xLabel="time (s)"
      yLabel={yLabel}
      cursor={t}
      onScrub={(x) => setPlayback({ t: Math.max(0, x), playing: false })}
      series={channels.filter((c) => tr.channels[c]).map((c, i) => ({ name: names?.[i] ?? c, x: tr.channels.t!, y: scale === 1 ? tr.channels[c]! : Float32Array.from(tr.channels[c]!, (v) => v * scale), color: colors[i % colors.length]! }))}
      markers={eventMarkers(result)}
    />
  );
}

// ---------------------------------------------------------------- parameter editor

export function ParamEditor({ design, onChange }: { design: DesignFile; onChange: (params: Record<string, number>) => void }) {
  const [draft, setDraft] = useState<Record<string, number>>(design.params);
  const [open, setOpen] = useState<string>('energy');
  const defs = paramsFor(design.concept);
  const groups = useMemo(() => {
    const g: Record<string, ParamDef[]> = {};
    for (const d of defs) (g[d.group] ??= []).push(d);
    return g;
  }, [defs]);
  const dirty = Object.keys(draft).some((k) => Math.abs((draft[k] ?? 0) - (design.params[k] ?? 0)) > 1e-12);
  return (
    <div className="space-y-2">
      {Object.entries(groups).map(([g, ds]) => (
        <div key={g} className="rounded-lg border border-line/70">
          <button onClick={() => setOpen(open === g ? '' : g)} className="flex w-full items-center justify-between px-2.5 py-1.5 text-left">
            <span className="label">{g}</span>
            <span className="text-[10px] text-dim">{open === g ? '−' : '+'}</span>
          </button>
          {open === g && (
            <div className="space-y-2 px-2.5 pb-2.5">
              {ds.map((d) => {
                const v = draft[d.key] ?? d.default;
                const conf = design.confidence[d.key];
                const src = design.paramSource[d.key];
                const changed = Math.abs(v - (design.params[d.key] ?? d.default)) > 1e-12;
                return (
                  <label key={d.key} className="block">
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className={changed ? 'text-accent' : 'text-mute'}>{d.label}</span>
                      <span className="flex items-center gap-1.5">
                        {src && src !== 'simulated' && <SourceBadge source={src} />}
                        {conf !== undefined && <Confidence value={conf} />}
                        <span className="num text-ink">{formatParam(d.key, v)}</span>
                      </span>
                    </div>
                    <input
                      type="range"
                      min={d.min}
                      max={d.max}
                      step={(d.max - d.min) / 400}
                      value={v}
                      onChange={(e) => setDraft({ ...draft, [d.key]: d.key === 'bandCount' ? Math.round(+e.target.value) : +e.target.value })}
                      className="w-full accent-[#ff6a2b]"
                    />
                  </label>
                );
              })}
            </div>
          )}
        </div>
      ))}
      <div className="flex gap-2">
        <button className="btn btn-accent flex-1 justify-center" disabled={!dirty} onClick={() => onChange(draft)}>
          Fork as new iteration & simulate
        </button>
        <button className="btn" disabled={!dirty} onClick={() => setDraft(design.params)}>
          Reset
        </button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- Monte Carlo

export function LandingMap({ runs, summary, target, height = 220, nominal }: { runs: McRun[]; summary?: MonteCarloSummary | null; target: { x: number; z: number; radius: number }; height?: number; nominal?: { x: number; z: number } | null }) {
  // top-down: x (throw) to the right, z down
  const xs = runs.map((r) => r.x).filter(Number.isFinite);
  const x0 = Math.min(target.x - 1.2, ...xs) - 0.1, x1 = Math.max(target.x + 1.2, ...xs) + 0.1;
  const zr = Math.max(0.8, ...runs.map((r) => Math.abs(r.z)).filter(Number.isFinite)) + 0.1;
  const W = 520;
  const sx = (x: number) => ((x - x0) / (x1 - x0)) * W;
  const sz = (z: number) => height / 2 + (z / zr) * (height / 2);
  const k = W / (x1 - x0);
  return (
    <svg viewBox={`0 0 ${W} ${height}`} className="w-full" style={{ maxHeight: height }}>
      <rect width={W} height={height} fill="#0e1115" rx="10" />
      {Array.from({ length: Math.floor(x1) - Math.ceil(x0) + 1 }, (_, i) => Math.ceil(x0) + i).map((m) => (
        <g key={m}>
          <line x1={sx(m)} x2={sx(m)} y1={0} y2={height} stroke="#1c2027" />
          <text x={sx(m) + 3} y={height - 5} fontSize="9" fill="#4b525d" className="num">{m} m</text>
        </g>
      ))}
      <line x1={0} x2={W} y1={sz(0)} y2={sz(0)} stroke="#1c2027" strokeDasharray="3 4" />
      <circle cx={sx(target.x)} cy={sz(target.z)} r={target.radius * k} fill="#ff6a2b12" stroke="#ff6a2b" strokeWidth="1.5" />
      {summary && (
        <ellipse cx={sx(summary.ellipse.cx)} cy={sz(summary.ellipse.cz)} rx={Math.max(1, summary.ellipse.a * k)} ry={Math.max(1, (summary.ellipse.b * height) / 2 / zr)} transform={`rotate(${(summary.ellipse.angle * 180) / Math.PI} ${sx(summary.ellipse.cx)} ${sz(summary.ellipse.cz)})`} fill="none" stroke="#6cb6ff" strokeDasharray="4 3" />
      )}
      {runs.map((r) =>
        Number.isFinite(r.x) ? <circle key={r.i} cx={sx(r.x)} cy={sz(r.z)} r={2.2} fill={r.tipped || r.stalled || r.partFailure ? '#ff4d5e' : r.success ? '#43d08a' : '#f2c14e'} opacity={0.75} /> : null,
      )}
      {nominal && <path d={`M${sx(nominal.x) - 5},${sz(nominal.z)} h10 M${sx(nominal.x)},${sz(nominal.z) - 5} v10`} stroke="#ffffff" strokeWidth="1.5" />}
      <g transform={`translate(${sx(0)},${sz(0)})`}>
        <rect x={-10} y={-7} width={20} height={14} rx={3} fill="#2a3039" />
      </g>
    </svg>
  );
}

export function MonteCarloPanel({ design, target }: { design: DesignFile; target: { x: number; z: number; radius: number } }) {
  const mc = useLab((s) => s.mc[design.id]);
  const prog = useLab((s) => s.mcProgress[design.id]);
  const run = useLab((s) => s.runMonteCarlo);
  const nominal = useLab((s) => s.results[design.id]?.landing);
  const [n, setN] = useState(500);
  const running = prog && prog.done < prog.n;
  return (
    <Panel
      title="Monte Carlo · tolerance, wind & floor"
      right={
        <>
          <select className="input py-0.5 text-[11px]" value={n} onChange={(e) => setN(+e.target.value)}>
            {[100, 250, 500, 1000].map((v) => (
              <option key={v} value={v}>{v} runs</option>
            ))}
          </select>
          <button className="btn py-1" disabled={!!running} onClick={() => run(design.id, n)}>
            {running ? <Spinner size={12} /> : '▶'} Run
          </button>
        </>
      }
    >
      {prog || mc ? (
        <div className="space-y-2">
          <LandingMap runs={prog?.runs ?? []} summary={running ? null : mc} target={target} nominal={nominal} />
          {running && (
            <div className="h-1 overflow-hidden rounded bg-line">
              <div className="h-full bg-accent transition-all" style={{ width: `${(prog.done / prog.n) * 100}%` }} />
            </div>
          )}
          {mc && !running && (
            <div className="grid grid-cols-4 gap-2 text-[11px]">
              {[
                ['Hit target', mc.pSuccess, 'good'],
                ['Tipped', mc.pTip, 'bad'],
                ['Stall / jam', mc.pStall, 'bad'],
                ['Part failure', mc.pPartFailure, 'bad'],
              ].map(([l, v, c]) => (
                <div key={l as string}>
                  <div className="text-mute">{l as string}</div>
                  <div className={`num text-[15px] ${(v as number) > 0.5 === (c === 'good') ? 'text-good' : (v as number) > 0.05 ? 'text-bad' : 'text-ink'}`}>{((v as number) * 100).toFixed(1)}%</div>
                </div>
              ))}
              <div className="col-span-4 text-mute">
                Range <span className="num text-ink">{(mc.meanRange * 1000).toFixed(0)} ± {(mc.stdRange * 1000).toFixed(0)} mm</span> · 95% landing ellipse{' '}
                <span className="num text-ink">{(mc.ellipse.a * 2000).toFixed(0)} × {(mc.ellipse.b * 2000).toFixed(0)} mm</span> · seed {mc.seed}
              </div>
            </div>
          )}
          <details className="text-[10.5px] text-dim">
            <summary className="cursor-pointer">Assumptions</summary>
            <ul className="mt-1 list-disc pl-4">{MC_ASSUMPTIONS.map((a) => <li key={a}>{a}</li>)}</ul>
          </details>
        </div>
      ) : (
        <Empty>Run hundreds of virtual throws with manufacturing tolerances, wind gusts and floor friction to see where the blanket really lands.</Empty>
      )}
    </Panel>
  );
}

export function paramLabel(k: string) {
  return PARAM_BY_KEY[k]?.label ?? k;
}

export function BarsForMetric({ items, k }: { items: { label: string; value: number; color?: string }[]; k: string }) {
  return <Bars items={items} format={(v) => (k === 'range' ? `${(v * 1000).toFixed(0)} mm` : v.toFixed(2))} />;
}

const SHORT: Record<string, string> = { 'latch-release': 'release', 'cord-cut': 'cord cut', 'cam-drop': 'cam drop', 'piston-fire': 'valve', 'arm-stop': 'stop hit', 'payload-release': 'blanket off', 'payload-land': 'landed', 'chassis-lift': 'wheels up', tip: 'tipped', 'latch-engage': 'clutch', stall: 'stall', 'latch-jam': 'jam', 'latch-slip': 'slip' };
export function eventMarkers(result: SimResult) {
  const seen = new Set<string>();
  return result.events
    .filter((e) => SHORT[e.kind] && !seen.has(e.kind) && seen.add(e.kind))
    .map((e) => ({ x: e.t, label: SHORT[e.kind]!, color: e.kind === 'tip' || e.kind === 'chassis-lift' || e.kind === 'stall' ? '#ff4d5e88' : undefined }));
}
