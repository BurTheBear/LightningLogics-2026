import { useMemo, useRef, useState } from 'react';
import { useDemo } from '../lib/demo';
import { CMAES, calibratableKeys, applyMultipliers, type CalibrationEval } from '@lab/sim';
import { PARAM_BY_KEY, formatParam, type CalibrationExplanation } from '@lab/schema';
import { useLab, type RealTest, type Calibration } from '../lib/store';
import { calibEval, calibDetail, simulateDesign, pool } from '../lib/simPool';
import { aiCall } from '../lib/ai';
import { toMeasured, type TrackOutput } from '../lib/footage';
import { Panel, Empty, LineChart, SourceBadge, Spinner, ErrorBox, AnimatedNumber, type Provenance } from '../components/ui';
import { paramLabel } from '../components/analysis';

const prov = (o: string): Provenance => (o === 'live' ? 'ai_estimate' : o === 'cache' ? 'cache' : 'fallback');
const deg = (a: number) => (a * 180) / Math.PI;

function CalibrationRun({ test }: { test: RealTest & { tracked: TrackOutput } }) {
  const design = useLab((s) => s.designs.find((d) => d.id === test.designId))!;
  const designs = useLab((s) => s.designs);
  const calib = useLab((s) => s.calibrations.filter((c) => c.testId === test.id).slice(-1)[0]);
  const available = useMemo(() => calibratableKeys(design), [design]);
  const [keys, setKeys] = useState<string[]>(available);
  const [running, setRunning] = useState(false);
  const [gen, setGen] = useState<{ g: number; best: number; history: number[]; evals: number } | null>(null);
  const [before, setBefore] = useState<CalibrationEval | null>(null);
  const [after, setAfter] = useState<CalibrationEval | null>(null);
  const [explain, setExplain] = useState<{ busy: boolean; env?: Awaited<ReturnType<typeof aiCall<CalibrationExplanation>>> }>({ busy: false });
  const [repredict, setRepredict] = useState<{ id: string; label: string; nominal: number; calibrated: number }[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const stop = useRef(false);
  const measured = useMemo(() => toMeasured(test.tracked), [test.tracked]);
  useDemo({ 'learn:run': () => run(), 'learn:explain': () => askWhy() });

  const run = async () => {
    setRunning(true);
    setErr(null);
    stop.current = false;
    setAfter(null);
    setExplain({ busy: false });
    setRepredict(null);
    try {
      const b = await calibDetail(design, keys, keys.map(() => 0), measured);
      setBefore(b);
      const es = new CMAES(keys.map(() => 0), 0.35, { lambda: Math.max(8, pool.size), seed: 3 });
      const history: number[] = [];
      let evals = 0;
      for (let g = 0; g < 18 && !stop.current; g++) {
        const xs = es.ask();
        // one candidate per worker
        const costs = await Promise.all(xs.map((x) => calibEval(design, keys, [x], measured).then((r) => r[0]!.cost)));
        es.tell(xs, costs);
        evals += xs.length;
        history.push(es.best.f);
        useLab.getState().bumpTests(xs.length);
        setGen({ g: g + 1, best: es.best.f, history: [...history], evals });
        if (es.sigma < 0.004) break;
      }
      const best = es.best.x;
      const a = await calibDetail(design, keys, best, measured);
      setAfter(a);
      const fitted = Object.fromEntries(keys.map((k, i) => [k, Math.exp(best[i]!)]));
      const c: Calibration = { designId: design.id, testId: test.id, keys, fitted, before: b.errorPct, after: a.errorPct, history, at: Date.now() };
      useLab.getState().addCalibration(c);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setRunning(false);
    }
  };

  const askWhy = async () => {
    if (!calib) return;
    setExplain({ busy: true });
    const body = {
      design: { id: design.id, label: design.label, concept: design.concept },
      parameters: calib.keys.map((k) => ({ key: k, label: paramLabel(k), unit: PARAM_BY_KEY[k]?.unit, nominal: design.params[k], fitted: (design.params[k] ?? 0) * calib.fitted[k]!, multiplier: calib.fitted[k] })),
      errorBeforePct: calib.before * 100,
      errorAfterPct: calib.after * 100,
      generations: calib.history.length,
    };
    const env = await aiCall<CalibrationExplanation>('calibration', body, 'calibration', undefined, test.synthetic ? test.id : `user:${test.id}`);
    setExplain({ busy: false, env });
  };

  const applyEverywhere = async () => {
    if (!calib) return;
    setRepredict([]);
    const out: { id: string; label: string; nominal: number; calibrated: number }[] = [];
    await Promise.all(
      designs.map(async (d) => {
        const ks = calib.keys.filter((k) => d.params[k] !== undefined);
        const [n, c] = await Promise.all([simulateDesign(d, { payloadModel: 'point', record: false }), simulateDesign(applyMultipliers(d, ks, ks.map((k) => Math.log(calib.fitted[k]!))), { payloadModel: 'point', record: false })]);
        out.push({ id: d.id, label: `${d.label} ${d.name}`, nominal: n.metrics.range ?? NaN, calibrated: c.metrics.range ?? NaN });
        useLab.getState().bumpTests(2);
      }),
    );
    out.sort((a, b) => designs.findIndex((d) => d.id === a.id) - designs.findIndex((d) => d.id === b.id));
    setRepredict(out);
  };

  const saveTwin = () => {
    if (!calib) return;
    const params = { ...design.params };
    const paramSource = { ...design.paramSource };
    for (const k of calib.keys) {
      params[k] = (params[k] ?? 0) * calib.fitted[k]!;
      paramSource[k] = 'measured';
    }
    const id = useLab.getState().addDesign({ ...design, id: `${design.id}-cal-${Date.now().toString(36)}`, label: `${design.label}·cal`, name: `${design.name} (calibrated to ${test.id})`, parentId: design.id, params, paramSource, author: 'calibration', changeSummary: `Fitted ${calib.keys.map(paramLabel).join(', ')} to footage`, notes: '', tested: false });
    useLab.getState().select(id);
    useLab.getState().setTab('prove');
  };

  const chart = useMemo(() => {
    const tr = test.tracked;
    const s = [{ name: 'measured', x: tr.t, y: tr.armAngle.map(deg), color: '#3ee0ff', source: 'measured' as const, width: 2 }] as { name: string; x: number[]; y: number[]; color: string; dashed?: boolean; source?: 'measured' | 'simulated'; width?: number }[];
    if (before) s.push({ name: 'twin before', x: before.simT, y: before.simAngle.map(deg), color: '#8a919c', dashed: true, source: 'simulated' });
    if (after) s.push({ name: 'twin after calibration', x: after.simT, y: after.simAngle.map(deg), color: '#ff6a2b', source: 'simulated' });
    return s;
  }, [test.tracked, before, after]);
  const pathChart = useMemo(() => {
    const tr = test.tracked;
    const s = [{ name: 'measured', x: tr.payload.map((p) => p.x), y: tr.payload.map((p) => p.y), color: '#3ee0ff', source: 'measured' as const }] as { name: string; x: number[]; y: number[]; color: string; dashed?: boolean; source?: 'measured' | 'simulated' }[];
    const clip = (e: CalibrationEval) => e.simPayload.filter((p) => p.t >= tr.t[0]! && p.t <= tr.t[tr.t.length - 1]!);
    if (before) s.push({ name: 'twin before', x: clip(before).map((p) => p.x), y: clip(before).map((p) => p.y), color: '#8a919c', dashed: true, source: 'simulated' });
    if (after) s.push({ name: 'after', x: clip(after).map((p) => p.x), y: clip(after).map((p) => p.y), color: '#ff6a2b', source: 'simulated' });
    return s;
  }, [test.tracked, before, after]);
  const truth = test.groundTruth?.multipliers;

  return (
    <div className="grid min-h-0 flex-1 grid-cols-[1.4fr_1fr] gap-3">
      <div className="flex min-h-0 flex-col gap-3 overflow-y-auto pr-1 [&>*]:shrink-0">
        <Panel title={`Self-calibration · ${design.label} vs ${test.id}`} right={<SourceBadge source="measured" />}>
          <div className="flex flex-wrap items-center gap-2">
            {available.map((k) => (
              <label key={k} className={`flex cursor-pointer items-center gap-1.5 rounded-lg border px-2 py-1 text-[12px] ${keys.includes(k) ? 'border-accent/50 bg-accent/10' : 'border-line'}`}>
                <input type="checkbox" className="accent-[#ff6a2b]" checked={keys.includes(k)} onChange={(e) => setKeys(e.target.checked ? [...keys, k] : keys.filter((x) => x !== k))} />
                {paramLabel(k)}
              </label>
            ))}
            <span className="flex-1" />
            {running ? <button className="btn" onClick={() => (stop.current = true)}>Stop</button> : null}
            <button className="btn btn-accent" disabled={running || !keys.length} onClick={run}>{running ? <><Spinner /> Fitting…</> : calib ? 'Re-run CMA-ES' : 'Fit the twin to the footage'}</button>
          </div>
          <p className="mt-2 text-[11.5px] text-mute">CMA-ES searches log-multipliers on the selected parameters. Each candidate is a full physics simulation compared against the tracked arm angle and blanket path (aligned at release). Every candidate counts as a real-world test you did not have to run.</p>
          {err && <ErrorBox error={err} />}
          {gen && (
            <div className="mt-3 grid grid-cols-[auto_1fr] items-center gap-4">
              <div className="leading-tight">
                <div className="label">generation</div>
                <div className="num text-[22px]"><AnimatedNumber value={gen.g} /></div>
                <div className="num text-[11px] text-mute">{gen.evals} sims</div>
              </div>
              <LineChart series={[{ name: 'best cost', x: gen.history.map((_, i) => i + 1), y: gen.history, color: '#ff6a2b', source: 'simulated' }]} height={90} xLabel="generation" yLabel="cost" />
            </div>
          )}
        </Panel>
        <Panel title="Arm angle — measured vs twin" right={<span className="text-[11px] text-mute">video time</span>}>
          {before ? <LineChart series={chart} height={170} xLabel="t (s)" yLabel="°" xRange={[Math.max(0, test.tracked.releaseT - 0.08), test.tracked.releaseT + 0.5]} /> : <Empty>Run the fit to overlay the twin.</Empty>}
        </Panel>
        <Panel title="Blanket path (side view)" right={<span className="text-[11px] text-mute">x, y in m</span>}>
          {before ? <LineChart series={pathChart} height={150} xLabel="x (m)" yLabel="y (m)" /> : <Empty>—</Empty>}
        </Panel>
      </div>
      <div className="flex min-h-0 flex-col gap-3 overflow-y-auto pr-1 [&>*]:shrink-0">
        <Panel title="What the footage taught the twin">
          {!calib ? (
            <Empty>No calibration yet.</Empty>
          ) : (
            <>
              <div className="mb-2 flex items-baseline gap-3">
                <span className="text-[12px] text-mute">trajectory error</span>
                <span className="num text-[18px] text-mute line-through">{(calib.before * 100).toFixed(1)}%</span>
                <span className="num text-[22px] text-good">{(calib.after * 100).toFixed(1)}%</span>
              </div>
              <table className="w-full text-[12px]">
                <thead>
                  <tr className="text-left text-[10.5px] uppercase tracking-wide text-dim">
                    <th className="py-1 font-normal">parameter</th>
                    <th className="py-1 text-right font-normal">nominal</th>
                    <th className="py-1 text-right font-normal">fitted</th>
                    <th className="py-1 text-right font-normal">×</th>
                    {truth && <th className="py-1 text-right font-normal" title="Only known because the footage is synthetic">hidden truth</th>}
                  </tr>
                </thead>
                <tbody>
                  {calib.keys.map((k) => (
                    <tr key={k} className="border-t border-line/60">
                      <td className="py-1.5">{paramLabel(k)}</td>
                      <td className="num py-1.5 text-right text-mute">{formatParam(k, design.params[k] ?? 0)}</td>
                      <td className="num py-1.5 text-right">{formatParam(k, (design.params[k] ?? 0) * calib.fitted[k]!)}</td>
                      <td className="num py-1.5 text-right text-accent">{calib.fitted[k]!.toFixed(2)}</td>
                      {truth && <td className="num py-1.5 text-right text-measured">{truth[k] ? truth[k]!.toFixed(2) : '—'}</td>}
                    </tr>
                  ))}
                </tbody>
              </table>
              {truth && <p className="mt-2 text-[11px] text-dim">The hidden-truth column exists only because this footage is synthetic; with real footage you would see the fitted values alone.</p>}
              <div className="mt-3 flex flex-wrap gap-2">
                <button className="btn btn-accent" onClick={saveTwin}>Save calibrated twin →</button>
                <button className="btn" onClick={applyEverywhere}>Re-predict every iteration</button>
                <button className="btn" disabled={explain.busy} onClick={askWhy}>{explain.busy ? <Spinner /> : null} What does this mean?</button>
              </div>
            </>
          )}
        </Panel>
        {explain.env && (
          <Panel title="Interpretation" right={<SourceBadge source={explain.env.ok ? prov(explain.env.origin) : 'fallback'} />}>
            {!explain.env.ok || !explain.env.data ? (
              <ErrorBox error={explain.env.error ?? 'failed'} />
            ) : (
              <div className="space-y-2 text-[12px]">
                <p className="font-medium">{explain.env.data.headline}</p>
                {explain.env.data.findings.map((f) => (
                  <div key={f.key} className="rounded-lg bg-panel2/50 p-2">
                    <b>{paramLabel(f.key)}</b> <span className="num text-mute">{f.nominal} → {f.fitted}</span>
                    <div className="text-mute">{f.interpretation}</div>
                  </div>
                ))}
                <div className="label pt-1">next steps</div>
                <ul className="list-disc space-y-1 pl-4">{explain.env.data.nextSteps.map((s) => <li key={s}>{s}</li>)}</ul>
              </div>
            )}
          </Panel>
        )}
        {repredict && (
          <Panel title="Every iteration, re-predicted with calibrated physics" right={<SourceBadge source="simulated" />}>
            {repredict.length === 0 ? <Spinner /> : (
              <table className="w-full text-[12px]">
                <thead><tr className="text-left text-[10.5px] uppercase tracking-wide text-dim"><th className="font-normal">design</th><th className="text-right font-normal">nominal range</th><th className="text-right font-normal">calibrated</th><th className="text-right font-normal">Δ</th></tr></thead>
                <tbody>
                  {repredict.map((r) => (
                    <tr key={r.id} className="border-t border-line/60">
                      <td className="py-1.5">{r.label}</td>
                      <td className="num text-right text-mute">{(r.nominal * 1000).toFixed(0)} mm</td>
                      <td className="num text-right">{(r.calibrated * 1000).toFixed(0)} mm</td>
                      <td className={`num text-right ${r.calibrated < r.nominal ? 'text-bad' : 'text-good'}`}>{((r.calibrated - r.nominal) * 1000).toFixed(0)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            <p className="mt-2 text-[11px] text-dim">Point-mass payload for speed. Only parameters each design actually has are scaled (e.g. band stiffness does not apply to the spring or flywheel designs).</p>
          </Panel>
        )}
      </div>
    </div>
  );
}

export function LearnView() {
  const tests = useLab((s) => s.realTests);
  const tracked = tests.filter((x): x is RealTest & { tracked: TrackOutput } => !!x.tracked);
  const [id, setId] = useState<string | null>(null);
  const test = tracked.find((x) => x.id === id) ?? tracked[0];
  if (!test) return <Empty>Learning needs tracked footage — render or upload a test video in <button className="text-accent underline" onClick={() => useLab.getState().setTab('capture')}>Capture</button> and press “Track markers”.</Empty>;
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      {tracked.length > 1 && (
        <select className="input w-60" value={test.id} onChange={(e) => setId(e.target.value)}>
          {tracked.map((x) => <option key={x.id} value={x.id}>{x.id}</option>)}
        </select>
      )}
      <CalibrationRun key={test.id} test={test} />
    </div>
  );
}
