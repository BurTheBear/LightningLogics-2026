import { useMemo, useState } from 'react';
import { CONCEPTS, diffDesigns, formatMetric, formatParam, METRIC_BY_KEY } from '@lab/schema';
import { useLab } from '../lib/store';
import { useResults, useTarget } from '../lib/hooks';
import { ReplayStage } from '../components/ReplayStage';
import { Studio } from '../three/Studio';
import { MechanismView } from '../three/MechanismView';
import { Scrubber } from '../components/Scrubber';
import { duration } from '../three/trace';
import { LineChart, Panel, Empty, designColor, Toggle } from '../components/ui';
import { LandingMap } from '../components/analysis';

const DIFF_METRICS = ['range', 'targetError', 'coverage', 'maxTilt', 'minSafetyFactor', 'launchSpeed', 'efficiency', 'filamentGrams', 'score'];

export function CompareView() {
  const designs = useLab((s) => s.designs);
  const compareIds = useLab((s) => s.compareIds);
  const toggle = useLab((s) => s.toggleCompare);
  const goals = useLab((s) => s.goals);
  const score = useLab((s) => s.score);
  const results = useResults(compareIds);
  const target = useTarget();
  const overlays = useLab((s) => s.overlays);
  const setOverlay = useLab((s) => s.setOverlay);
  const [view, setView] = useState<'lanes' | 'overlay'>('lanes');
  const ds = compareIds.map((id) => designs.find((d) => d.id === id)).filter((d): d is NonNullable<typeof d> => !!d);
  const lanes = ds.flatMap((d, i) => (results[i] ? [{ id: d.id, label: `${d.label} · ${d.name}`, result: results[i]!, color: designColor(designs.indexOf(d)) }] : []));
  const a = ds[0], b = ds[1];
  const ra = results[0], rb = results[1];
  const diff = a && b ? diffDesigns(a, b) : null;
  void goals;

  const allResults = useLab((s) => s.results);
  const evo = useMemo(() => designs.filter((d) => allResults[d.id]), [designs, allResults]);

  return (
    <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_420px] gap-3">
      <div className="flex min-h-0 flex-col gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="label mr-1">Compare</span>
          {designs.map((d, i) => (
            <button key={d.id} onClick={() => toggle(d.id)} className={`flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11.5px] ${compareIds.includes(d.id) ? 'border-transparent bg-panel2 text-ink' : 'border-line text-mute'}`}>
              <span className="h-2 w-2 rounded-full" style={{ background: compareIds.includes(d.id) ? designColor(i) : '#3a414c' }} />
              {d.label}
            </button>
          ))}
          <span className="ml-auto flex gap-1">
            <Toggle on={view === 'lanes'} onChange={() => setView('lanes')} label="side by side" />
            <Toggle on={view === 'overlay'} onChange={() => setView('overlay')} label="overlay (morph)" />
            <Toggle on={overlays.ghost} onChange={(v) => setOverlay('ghost', v)} label="tint" />
          </span>
        </div>
        {lanes.length === 0 ? (
          <Panel className="flex-1"><Empty>Pick up to four iterations to replay in sync.</Empty></Panel>
        ) : view === 'lanes' ? (
          <ReplayStage lanes={lanes} target={target} />
        ) : (
          <div className="relative h-full overflow-hidden rounded-2xl border border-line">
            <Studio target={target} initial={[0.9, 0.6, 1.6]} lookAt={[0.15, 0.2, 0]}>
              {lanes.map((l, i) => (
                <MechanismView key={l.id} result={l.result} align tint={i > 0 ? l.color : undefined} opacity={i > 0 ? 0.42 : 1} showOverlays={i === 0} stressGlow={i === 0} />
              ))}
            </Studio>
            <div className="pointer-events-none absolute left-3 top-3 text-[11px] text-mute">Solid: {lanes[0]?.label}. Translucent: the others, aligned at release — geometry changes read as a morph.</div>
            <div className="absolute inset-x-3 bottom-3">
              <Scrubber duration={Math.max(...lanes.map((l) => duration(l.result)))} />
            </div>
          </div>
        )}
      </div>
      <div className="flex min-h-0 flex-col gap-3 overflow-y-auto [&>*]:shrink-0">
        {a && b && diff && (
          <Panel title={`What changed · ${a.label} → ${b.label}`}>
            {diff.conceptChanged && (
              <div className="mb-2 rounded-md bg-accent/10 px-2 py-1 text-[11.5px] text-accent">
                Mechanism changed: {CONCEPTS[a.concept].label} → {CONCEPTS[b.concept].label}
              </div>
            )}
            <table className="w-full text-[11.5px]">
              <tbody>
                {diff.params.slice(0, 12).map((p) => (
                  <tr key={p.key} className="border-t border-line/60">
                    <td className="py-1 text-mute">{p.label}</td>
                    <td className="num py-1 text-right text-dim">{p.from !== undefined ? formatParam(p.key, p.from) : '—'}</td>
                    <td className="px-1 text-dim">→</td>
                    <td className="num py-1 text-ink">{p.to !== undefined ? formatParam(p.key, p.to) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {ra && rb && (
              <>
                <div className="label mb-1 mt-3">Simulated effect</div>
                <table className="w-full text-[11.5px]">
                  <tbody>
                    {DIFF_METRICS.map((k) => {
                      const va = k === 'score' ? score(a.id) ?? NaN : ra.metrics[k];
                      const vb = k === 'score' ? score(b.id) ?? NaN : rb.metrics[k];
                      const def = METRIC_BY_KEY[k]!;
                      const d = (vb ?? NaN) - (va ?? NaN);
                      const good = def.better === 'none' || !Number.isFinite(d) || Math.abs(d) < 1e-9 ? null : def.better === 'max' ? d > 0 : d < 0;
                      return (
                        <tr key={k} className="border-t border-line/60">
                          <td className="py-1 text-mute">{def.label}</td>
                          <td className="num py-1 text-right text-dim">{formatMetric(k, va)}</td>
                          <td className="px-1 text-dim">→</td>
                          <td className={`num py-1 ${good === null ? 'text-ink' : good ? 'text-good' : 'text-bad'}`}>{formatMetric(k, vb)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </>
            )}
          </Panel>
        )}
        {lanes.length > 0 && (
          <Panel title="Payload height vs distance">
            <LineChart
              height={150}
              xLabel="x (m)"
              yLabel="y (m)"
              series={lanes.map((l) => ({ name: l.label.split(' · ')[0]!, x: l.result.trace!.channels.payX!, y: l.result.trace!.channels.payY!, color: l.color! }))}
              markers={[{ x: target.x, label: 'target', color: '#ff6a2b' }]}
            />
          </Panel>
        )}
        {lanes.length > 0 && (
          <Panel title="Nominal landing points">
            <LandingMap runs={lanes.map((l, i) => ({ i, x: l.result.landing?.x ?? NaN, z: l.result.landing?.z ?? 0, success: !!l.result.metrics.success, stalled: !!l.result.metrics.stalled, tipped: !!l.result.metrics.tipped, partFailure: false, metrics: {} }))} target={target} height={150} />
          </Panel>
        )}
        {evo.length > 1 && (
          <Panel title="Evolution across iterations">
            <LineChart
              height={140}
              yRange={[0, 100]}
              yFormat={(v) => `${v}`}
              series={[
                { name: 'score', x: evo.map((_, i) => i + 1), y: evo.map((d) => (score(d.id) ?? 0) * 100), color: '#ff6a2b' },
                { name: 'range (% of target)', x: evo.map((_, i) => i + 1), y: evo.map((d) => Math.min(100, ((allResults[d.id]!.metrics.range ?? 0) / goals.target) * 100)), color: '#6cb6ff', dashed: true },
              ]}
              xLabel="iteration #"
            />
          </Panel>
        )}
      </div>
    </div>
  );
}
