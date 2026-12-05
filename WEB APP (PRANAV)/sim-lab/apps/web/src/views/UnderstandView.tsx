import { useEffect, useMemo, useRef, useState } from 'react';
import { useDemo } from '../lib/demo';
import { motion } from 'framer-motion';
import { DesignFile, PARAM_BY_KEY, formatParam, normalizeDesign, defaultParams, CONCEPTS, type Forensics, type ForensicClaim, type VideoEvents } from '@lab/schema';
import type { SimResult } from '@lab/sim';
import { useLab, type RealTest } from '../lib/store';
import { simulateDesign } from '../lib/simPool';
import { aiCall } from '../lib/ai';
import { measuredEvents, type TrackOutput } from '../lib/footage';
import { fireTime } from '../three/trace';
import { Studio } from '../three/Studio';
import { MechanismView } from '../three/MechanismView';
import { ReplayStage } from '../components/ReplayStage';
import { Panel, Empty, SourceBadge, Confidence, Spinner, ErrorBox, LineChart, type Provenance } from '../components/ui';
import { paramLabel } from '../components/analysis';

const prov = (o: string): Provenance => (o === 'live' ? 'ai_estimate' : o === 'cache' ? 'cache' : 'fallback');

// ---------------------------------------------------------------- photo → twin

function PhotoOverlay({ url, parts, hover }: { url: string; parts: { name: string; bbox: [number, number, number, number] | null; confidence: number }[]; hover: number | null }) {
  const [size, setSize] = useState<[number, number] | null>(null);
  useEffect(() => {
    const im = new Image();
    im.onload = () => setSize([im.naturalWidth, im.naturalHeight]);
    im.src = url;
  }, [url]);
  if (!size) return null;
  const [w, h] = size;
  const col = (c: number) => (c >= 0.75 ? '#43d08a' : c >= 0.5 ? '#f2c14e' : '#ff4d5e');
  return (
    <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="xMidYMid meet" className="h-full w-full">
      <image href={url} width={w} height={h} />
      {parts.map((p, i) =>
        p.bbox ? (
          <g key={i} opacity={hover === null || hover === i ? 1 : 0.2}>
            <rect x={p.bbox[0] * w} y={p.bbox[1] * h} width={p.bbox[2] * w} height={p.bbox[3] * h} fill="none" stroke={col(p.confidence)} strokeWidth={w / 420} rx={w / 300} />
            <rect x={p.bbox[0] * w} y={p.bbox[1] * h - w / 52} width={(p.name.length + 5) * w * 0.0078} height={w / 55} fill="#0e1014cc" rx={w / 500} />
            <text x={p.bbox[0] * w + w / 260} y={p.bbox[1] * h - w / 160} fontSize={w / 75} fill="#e9ecf1">{p.name} <tspan fill={col(p.confidence)}>{(p.confidence * 100).toFixed(0)}%</tspan></text>
          </g>
        ) : null,
      )}
    </svg>
  );
}

function TwinSection() {
  const twin = useLab((s) => s.twin);
  const images = useLab((s) => s.capture.images);
  const designs = useLab((s) => s.designs);
  const [hover, setHover] = useState<number | null>(null);
  const [created, setCreated] = useState<string | null>(null);
  const photo = images.find((i) => i.kind === 'photo');
  const twinDesign = useMemo(() => {
    if (!twin?.data) return null;
    const d = twin.data;
    const params = { ...defaultParams(d.concept) };
    const confidence: Record<string, number> = {};
    const paramSource: Record<string, 'ai_estimate'> = {};
    for (const p of d.params) {
      if (!PARAM_BY_KEY[p.key]) continue;
      params[p.key] = p.value;
      confidence[p.key] = p.confidence;
      paramSource[p.key] = 'ai_estimate';
    }
    return normalizeDesign(DesignFile.parse({ id: 'twin-preview', name: 'Twin from photos', label: 'T', concept: d.concept, params: { ...params, targetDistance: useLab.getState().goals.target }, confidence, paramSource, author: 'twin', changeSummary: d.summary }));
  }, [twin]);
  const [preview, setPreview] = useState<SimResult | null>(null);
  useEffect(() => {
    if (!twinDesign) return;
    let live = true;
    void simulateDesign(twinDesign, { payloadModel: 'point', record: true }).then((r) => live && setPreview(r));
    return () => { live = false; };
  }, [twinDesign]);

  if (!twin) return <Empty>No twin yet — add a photo in <button className="text-accent underline" onClick={() => useLab.getState().setTab('capture')}>Capture</button> and press “Build digital twin”.</Empty>;
  if (!twin.ok || !twin.data) return <ErrorBox error={twin.error ?? 'Twin inference failed.'} />;
  const d = twin.data;
  const create = () => {
    if (!twinDesign) return;
    const asBuilt = designs.find((x) => x.id === 'v1');
    const id = useLab.getState().addDesign({ ...twinDesign, id: `twin-${Date.now().toString(36)}`, label: 'V1·T', name: 'V1 twin from photos', parentId: asBuilt ? 'v1' : null });
    setCreated(id);
    useLab.getState().bumpTests(1);
  };
  return (
    <div className="grid min-h-0 flex-1 grid-cols-[1.1fr_1fr] gap-3">
      <div className="flex min-h-0 flex-col gap-3">
        <div className="grid min-h-[300px] flex-1 grid-cols-2 gap-2">
          <div className="relative overflow-hidden rounded-2xl border border-line bg-black">
            <span className="absolute left-2 top-2 z-10 rounded bg-graphite/80 px-1.5 py-0.5 text-[10.5px] text-mute">REALITY · photo{photo?.example ? ' (rendered stand-in)' : ''}</span>
            {photo ? (
              <PhotoOverlay url={photo.url} parts={d.parts} hover={hover} />
            ) : (
              <Empty>photo not available</Empty>
            )}
          </div>
          <div className="relative overflow-hidden rounded-2xl border border-line bg-graphite">
            <span className="absolute left-2 top-2 z-10 rounded bg-graphite/80 px-1.5 py-0.5 text-[10.5px] text-mute">TWIN · {CONCEPTS[d.concept].label}</span>
            {preview ? (
              <Studio initial={[0.55, 0.42, 0.78]} lookAt={[0, 0.14, 0]} distanceMarks={false}>
                <MechanismView result={preview} timeOverride={() => 0} showOverlays={false} stressGlow={false} />
              </Studio>
            ) : (
              <div className="flex h-full items-center justify-center"><Spinner /></div>
            )}
          </div>
        </div>
        <Panel title="What Claude saw" right={<SourceBadge source={prov(twin.origin)} />}>
          <p className="text-[12.5px] leading-relaxed">{d.summary}</p>
          <div className="mt-2 text-[11.5px] text-mute">
            Scale reference: <b className="text-ink">{d.reference.kind}</b>
            {d.reference.realSizeMm ? ` (${d.reference.realSizeMm} mm)` : ''} — {d.reference.note}
          </div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {d.parts.map((p, i) => (
              <span key={i} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} className="cursor-default rounded-md border border-line bg-panel2 px-1.5 py-0.5 text-[11px]">
                {p.name} <Confidence value={p.confidence} />
              </span>
            ))}
          </div>
        </Panel>
      </div>
      <div className="flex min-h-0 flex-col gap-3 overflow-y-auto pr-1 [&>*]:shrink-0">
        <Panel title="Inferred parameters" right={<SourceBadge source="ai_estimate" />}>
          <table className="w-full text-[12px]">
            <tbody>
              {d.params.map((p) => (
                <tr key={p.key} className="border-b border-line/60 align-top">
                  <td className="py-1.5 pr-2">
                    <div>{paramLabel(p.key)}</div>
                    <div className="text-[10.5px] text-dim">{p.reasoning}</div>
                  </td>
                  <td className="num whitespace-nowrap py-1.5 pr-2 text-right">{PARAM_BY_KEY[p.key] ? formatParam(p.key, p.value) : p.value}</td>
                  <td className="py-1.5"><Confidence value={p.confidence} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>
        <Panel title="Assumptions">
          <ul className="list-disc space-y-1 pl-4 text-[12px] text-mute">{d.assumptions.map((a) => <li key={a}>{a}</li>)}</ul>
        </Panel>
        <div className="flex items-center gap-2">
          <button className="btn btn-accent" onClick={create} disabled={!!created}>{created ? '✓ Added to timeline' : 'Add twin as an iteration'}</button>
          {created && <button className="btn" onClick={() => { useLab.getState().select(created); useLab.getState().setTab('prove'); }}>Simulate it →</button>}
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- footage ↔ twin

/** Plays the tracked frames of a test in lock-step with the simulation clock. */
function FramePlayer({ tracked, offset, showMarks = true }: { tracked: TrackOutput; offset: number; showMarks?: boolean }) {
  const img = useRef<HTMLImageElement>(null);
  const dot = useRef<SVGCircleElement>(null);
  const label = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    let raf = 0;
    const tick = () => {
      const t = useLab.getState().playback.t - offset;
      let i = 0;
      while (i < tracked.t.length - 1 && tracked.t[i + 1]! <= t) i++;
      const frame = Math.max(0, Math.round(t * tracked.fps));
      // thumbs are indexed in tracked-row order; find nearest row by time
      const k = Math.min(tracked.thumbs.length - 1, Math.max(0, i));
      if (img.current && tracked.thumbs[k] && img.current.src !== tracked.thumbs[k]) img.current.src = tracked.thumbs[k]!;
      const m = tracked.marker[k];
      if (dot.current && m) {
        dot.current.setAttribute('cx', String(m.u / tracked.width));
        dot.current.setAttribute('cy', String(m.v / tracked.height));
      }
      if (label.current) label.current.textContent = `frame ${frame} · t ${(t * 1000).toFixed(0)} ms`;
      raf = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, [tracked, offset]);
  return (
    <div className="relative h-full w-full bg-black">
      <img ref={img} className="h-full w-full object-contain" alt="" />
      {showMarks && (
        <svg viewBox="0 0 1 1" preserveAspectRatio="none" className="pointer-events-none absolute inset-0 h-full w-full" style={{ aspectRatio: `${tracked.width}/${tracked.height}` }}>
          <circle ref={dot} r={0.012} fill="none" stroke="#3ee0ff" style={{ strokeWidth: 1.5 }} vectorEffect="non-scaling-stroke" />
        </svg>
      )}
      <span ref={label} className="num absolute bottom-2 left-2 rounded bg-graphite/80 px-1.5 text-[10.5px] text-mute" />
    </div>
  );
}

function ClaimCard({ c, root, onJump }: { c: ForensicClaim; root?: boolean; onJump: (c: ForensicClaim) => void }) {
  return (
    <motion.button layout onClick={() => onJump(c)} className={`w-full rounded-xl border p-2.5 text-left transition hover:border-accent/60 ${root ? 'border-bad/50 bg-bad/5' : 'border-line bg-panel2/40'}`}>
      <div className="flex items-center justify-between gap-2">
        <span className="text-[12.5px] font-medium">{root ? 'Root cause · ' : ''}{c.title}</span>
        <span className="num shrink-0 text-[10.5px] text-mute">{(c.t * 1000).toFixed(0)} ms ▸</span>
      </div>
      <p className="mt-1 text-[11.5px] leading-relaxed text-mute">{c.statement}</p>
      <div className="mt-1.5 flex flex-wrap gap-1.5">
        {c.evidence.map((e, i) => (
          <span key={i} className="inline-flex items-center gap-1 rounded-md bg-graphite/60 px-1.5 py-0.5 text-[10.5px]">
            {e.quantity}: <b className="num">{e.value}{e.unit ? ` ${e.unit}` : ''}</b> <SourceBadge source={e.source} />
          </span>
        ))}
        <Confidence value={c.confidence} />
      </div>
    </motion.button>
  );
}

function FootageSection({ test }: { test: RealTest & { tracked: TrackOutput } }) {
  const design = useLab((s) => s.designs.find((d) => d.id === test.designId))!;
  const forensics = useLab((s) => s.forensics[test.id]);
  const calib = useLab((s) => s.calibrations.filter((c) => c.testId === test.id).slice(-1)[0]);
  const t = useLab((s) => s.playback.t);
  // The footage is compared with the point-mass payload model — the same model calibration fits with.
  const [result, setResult] = useState<SimResult | null>(null);
  useEffect(() => {
    let live = true;
    void simulateDesign(design, { payloadModel: 'point', record: true, recordHz: 240 }, useLab.getState().meshes).then((r) => {
      if (!live) return;
      setResult(r);
      useLab.getState().bumpTests(1);
    });
    return () => { live = false; };
  }, [design]);
  const [busy, setBusy] = useState<string | null>(null);
  const tracked = test.tracked;
  const offset = result ? fireTime(result) - tracked.releaseT : 0;
  const mevents = useMemo(() => measuredEvents(tracked), [tracked]);
  const [vErr, setVErr] = useState<string | null>(null);
  // presentation mode: queue the AI reads until the twin's simulation is ready
  const [queued, setQueued] = useState<('events' | 'forensics')[]>([]);
  useDemo({ 'understand:events': () => setQueued((q) => [...q, 'events']), 'understand:forensics': () => setQueued((q) => [...q, 'forensics']) });
  useEffect(() => {
    if (!result || !queued.length || busy) return;
    const [next, ...rest] = queued;
    setQueued(rest);
    void (next === 'events' ? readEvents() : explain());
  }, [result, queued, busy]); // eslint-disable-line react-hooks/exhaustive-deps

  const readEvents = async () => {
    setBusy('events');
    setVErr(null);
    const picks = new Set<number>();
    const idx = (tt: number) => tracked.t.reduce((best, x, i) => (Math.abs(x - tt) < Math.abs(tracked.t[best]! - tt) ? i : best), 0);
    for (const e of mevents) for (const d of [-0.02, 0, 0.03]) picks.add(idx(e.t + d));
    for (let k = 0; k < 4; k++) picks.add(idx(tracked.releaseT + 0.1 + k * 0.12));
    const frames = await Promise.all(
      [...picks].sort((a, b) => a - b).slice(0, 14).map(async (i) => {
        const blob = await (await fetch(tracked.thumbs[i]!)).blob();
        const data = await new Promise<string>((r) => { const fr = new FileReader(); fr.onload = () => r(String(fr.result).split(',')[1]!); fr.readAsDataURL(blob); });
        return { frame: Math.round(tracked.t[i]! * tracked.fps), t: tracked.t[i]!, image: { data, mediaType: 'image/jpeg' } };
      }),
    );
    const env = await aiCall<VideoEvents>('video-events', { frames, tracked: { releaseT: tracked.releaseT, fps: tracked.fps, measuredEvents: mevents }, simEvents: result?.events.map((e) => ({ t: e.t - offset, kind: e.kind, label: e.label })) }, 'video-events', undefined, test.synthetic ? test.id : `user:${test.id}`);
    setBusy(null);
    if (!env.ok) setVErr(env.error ?? 'failed');
    else useLab.getState().setRealTest(test.id, { events: env });
  };

  const explain = async () => {
    if (!result) return;
    setBusy('forensics');
    const partIds = result.bodies.flatMap((b) => b.parts.map((p) => p.id));
    const land = mevents.find((e) => e.kind === 'blanket-landed');
    const env = await aiCall<Forensics>(
      'forensics',
      {
        design: { id: design.id, label: design.label, concept: design.concept, params: design.params, notes: design.notes },
        sim: { metrics: result.metrics, events: result.events, stresses: result.stresses.slice(0, 6), checks: result.checks },
        measured: { releaseT_videoTime: tracked.releaseT, simTimeOffset: offset, events: mevents.map((e) => ({ ...e, simT: e.t + offset })), landingX: land ? tracked.payload.find((p) => p.t >= land.t)?.x : null },
        calibration: calib ? { fitted: calib.fitted, errorBefore: calib.before, errorAfter: calib.after } : null,
        fps: tracked.fps,
        partIds,
      },
      'forensics',
      undefined,
      test.synthetic ? test.id : `user:${test.id}`,
    );
    setBusy(null);
    useLab.getState().setForensics(test.id, env);
  };

  const jump = (c: ForensicClaim) => {
    useLab.getState().setPlayback({ t: Math.max(0, c.t), playing: false, focusPart: c.partId });
  };

  const angleSeries = useMemo(() => {
    const s = [{ name: 'measured (video)', x: tracked.t.map((x) => x + offset), y: tracked.armAngle.map((a) => (a * 180) / Math.PI), color: '#3ee0ff', source: 'measured' as const }];
    if (result?.trace) s.push({ name: 'simulated (nominal twin)', x: Array.from(result.trace.channels.t!), y: Array.from(result.trace.channels.armAngle!).map((a) => (a * 180) / Math.PI), color: '#ff6a2b', source: 'simulated' as const } as never);
    return s;
  }, [tracked, result, offset]);

  const focus = useLab((s) => s.playback.focusPart);
  const simLand = result?.metrics.range;
  const realLand = tracked.payload.length ? tracked.payload[tracked.payload.length - 1]!.x : null;

  return (
    <div className="grid min-h-0 flex-1 grid-cols-[1.45fr_1fr] gap-3">
      <div className="flex min-h-0 flex-col gap-3">
        <div className="grid min-h-[280px] flex-1 grid-cols-2 gap-2">
          <div className="relative overflow-hidden rounded-2xl border border-line">
            <span className="absolute left-2 top-2 z-10 rounded bg-graphite/80 px-1.5 py-0.5 text-[10.5px] text-measured">REALITY · {test.id}{test.synthetic ? ' (synthetic)' : ''}</span>
            <FramePlayer tracked={tracked} offset={offset} />
          </div>
          <div className="relative min-h-0">
            <span className="absolute left-2 top-2 z-10 rounded bg-graphite/80 px-1.5 py-0.5 text-[10.5px] text-accent">TWIN · {design.label} as designed · point-mass payload</span>
            {result ? <ReplayStage lanes={[{ id: design.id, label: design.label, result }]} showToggles={false} highlight={focus} /> : <div className="flex h-full items-center justify-center rounded-2xl border border-line"><Spinner /></div>}
          </div>
        </div>
        <Panel title="Arm angle — reality vs twin" right={<span className="text-[11px] text-mute">aligned at release</span>}>
          <LineChart
            series={angleSeries}
            height={140}
            yLabel="°"
            xLabel="sim time (s)"
            cursor={t}
            onScrub={(x) => useLab.getState().setPlayback({ t: x, playing: false })}
            markers={[...mevents.map((e) => ({ x: e.t + offset, label: e.kind === 'latch-released' ? 'release' : e.kind === 'arm-hit-stop' ? 'stop' : 'land', color: '#3ee0ff' })), ...(forensics?.data ? [forensics.data.rootCause, ...forensics.data.contributing].map((c, i) => ({ x: c.t, label: `#${i + 1}`, color: '#ff4d5e' })) : [])]}
          />
          <div className="mt-1 flex gap-4 text-[11.5px]">
            <span>Landing — real: <b className="num text-measured">{realLand !== null ? `${(realLand * 1000).toFixed(0)} mm` : '—'}</b> <SourceBadge source="measured" /></span>
            <span>twin: <b className="num text-accent">{simLand !== undefined ? `${(simLand * 1000).toFixed(0)} mm` : '—'}</b> <SourceBadge source="simulated" /></span>
            {realLand !== null && simLand !== undefined && <span className="text-mute">gap {(Math.abs(simLand - realLand) * 1000).toFixed(0)} mm — the twin is optimistic; Learn will fit it</span>}
          </div>
        </Panel>
      </div>
      <div className="flex min-h-0 flex-col gap-3 overflow-y-auto pr-1 [&>*]:shrink-0">
        <Panel title="Events in the footage" right={<button className="btn" disabled={busy === 'events'} onClick={readEvents}>{busy === 'events' ? <Spinner /> : null} Read frames with Claude</button>}>
          <div className="space-y-1">
            {mevents.map((e) => (
              <button key={e.kind} className="flex w-full items-center justify-between rounded-md px-1.5 py-1 text-left text-[12px] hover:bg-panel2" onClick={() => useLab.getState().setPlayback({ t: e.t + offset, playing: false })}>
                <span>{e.label}</span>
                <span className="flex items-center gap-2"><span className="num text-[11px] text-mute">frame {e.frame}</span><SourceBadge source="measured" /></span>
              </button>
            ))}
            {test.events?.data?.events.map((e, i) => (
              <button key={i} className="flex w-full items-center justify-between rounded-md px-1.5 py-1 text-left text-[12px] hover:bg-panel2" onClick={() => useLab.getState().setPlayback({ t: e.t + offset, playing: false })} title={e.evidence}>
                <span>{e.label}</span>
                <span className="flex items-center gap-2"><span className="num text-[11px] text-mute">frame {e.frame}</span><Confidence value={e.confidence} /><SourceBadge source={prov(test.events!.origin)} /></span>
              </button>
            ))}
            {test.events?.data?.notes && <p className="px-1.5 pt-1 text-[11px] text-mute">{test.events.data.notes}</p>}
            {vErr && <ErrorBox error={vErr} />}
          </div>
        </Panel>
        <Panel title="Forensics — why did it miss?" right={<button className="btn btn-accent" disabled={busy === 'forensics' || !result} onClick={explain}>{busy === 'forensics' ? <><Spinner /> Analysing…</> : forensics ? 'Re-run' : 'Explain the failure'}</button>}>
          {!forensics && <p className="text-[12px] text-mute">Claude compares the tracked footage with the simulated twin and names the root cause. Click a claim to jump both views to that moment and highlight the part.</p>}
          {forensics && !forensics.ok && <ErrorBox error={forensics.error ?? 'failed'} onRetry={explain} />}
          {forensics?.data && (
            <div className="space-y-2">
              <div className="flex justify-end"><SourceBadge source={prov(forensics.origin)} /></div>
              <ClaimCard c={forensics.data.rootCause} root onJump={jump} />
              {forensics.data.contributing.map((c, i) => <ClaimCard key={i} c={c} onJump={jump} />)}
              <div className="rounded-xl border border-line p-2.5">
                <div className="label mb-1">Recommendations</div>
                <ul className="list-disc space-y-1 pl-4 text-[12px]">{forensics.data.recommendations.map((r) => <li key={r}>{r}</li>)}</ul>
              </div>
              <button className="btn w-full" onClick={() => useLab.getState().setTab('learn')}>Calibrate the twin to this footage →</button>
            </div>
          )}
        </Panel>
      </div>
    </div>
  );
}

export function UnderstandView() {
  const tests = useLab((s) => s.realTests);
  const twin = useLab((s) => s.twin);
  const tracked = tests.filter((x): x is RealTest & { tracked: TrackOutput } => !!x.tracked);
  const [sub, setSub] = useState<'twin' | 'footage'>(twin || !tracked.length ? 'twin' : 'footage');
  const [testId, setTestId] = useState<string | null>(null);
  const test = tracked.find((x) => x.id === testId) ?? tracked[0];
  useDemo({ 'understand:twin': () => setSub('twin'), 'understand:footage': () => setSub('footage') });
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <div className="flex items-center gap-1">
        {(['twin', 'footage'] as const).map((k) => (
          <button key={k} onClick={() => setSub(k)} className={`rounded-lg px-3 py-1.5 text-[12.5px] ${sub === k ? 'bg-panel2 text-ink' : 'text-mute hover:text-ink'}`}>
            {k === 'twin' ? 'Photos → twin' : 'Footage vs twin · forensics'}
          </button>
        ))}
        {sub === 'footage' && tracked.length > 1 && (
          <select className="input ml-2" value={test?.id} onChange={(e) => setTestId(e.target.value)}>
            {tracked.map((x) => <option key={x.id} value={x.id}>{x.id}</option>)}
          </select>
        )}
      </div>
      {sub === 'twin' ? (
        <TwinSection />
      ) : test ? (
        <FootageSection key={test.id} test={test} />
      ) : (
        <Empty>No tracked footage yet — render or upload a test video in <button className="text-accent underline" onClick={() => useLab.getState().setTab('capture')}>Capture</button> and press “Track markers”.</Empty>
      )}
    </div>
  );
}
