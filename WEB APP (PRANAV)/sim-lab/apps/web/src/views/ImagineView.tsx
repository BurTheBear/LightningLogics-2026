import { useEffect, useMemo, useRef, useState } from 'react';
import { useDemo } from '../lib/demo';
import { AnimatePresence, motion } from 'framer-motion';
import { formatMetric, type AskAnswer, type DesignReview, type GoalSpec } from '@lab/schema';
import { goalsFromSpec } from '@lab/sim';
import { runAgent, replayAgent, goalsByRule, ROLE_INFO, type AgentRole, type RecordedAgent, type AgentEvent } from '@lab/agents';
import { useLab } from '../lib/store';
import { aiCall, agentStepCall, cached } from '../lib/ai';
import { makeExecutor, judgeByRule } from '../lib/agentTools';
import { Panel, SourceBadge, Spinner, ErrorBox, Empty, type Provenance } from '../components/ui';
import { MicButton } from './CaptureView';

const prov = (o: string): Provenance => (o === 'live' ? 'ai_estimate' : o === 'cache' ? 'cache' : o === 'rule' ? 'rule' : 'fallback');
const AUTHOR_COLOR: Record<string, string> = { human: '#c9ced6', inventor: ROLE_INFO.inventor.color, engineer: ROLE_INFO.engineer.color, critic: ROLE_INFO.critic.color, calibration: '#3ee0ff', twin: '#43d08a' };

// ---------------------------------------------------------------- goals

function GoalsPanel() {
  const goalText = useLab((s) => s.goalText);
  const spec = useLab((s) => s.goalSpec);
  const [text, setText] = useState(goalText);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useDemo({ 'imagine:goal': () => apply() });
  const apply = async () => {
    setBusy(true);
    setErr(null);
    const env = await aiCall<GoalSpec>('goals', { text }, 'goals', undefined, text);
    let s: GoalSpec, origin: string;
    if (env.ok && env.data) { s = env.data; origin = env.origin; }
    else { s = goalsByRule(text); origin = 'rule'; setErr(env.error ? `${env.error} — used keyword rules instead.` : null); }
    const st = useLab.getState();
    st.setGoals(goalsFromSpec(s, st.goals), text);
    st.setGoalSpec({ spec: s, origin });
    setBusy(false);
  };
  return (
    <Panel title="Goal" right={spec ? <SourceBadge source={prov(spec.origin)} /> : null}>
      <textarea className="input h-[62px] w-full resize-none" value={text} onChange={(e) => setText(e.target.value)} />
      <div className="mt-2 flex items-center justify-between gap-2">
        <MicButton onText={(t) => setText(t)} label="Say it" />
        <button className="btn btn-accent" disabled={busy || !text.trim()} onClick={apply}>{busy ? <Spinner /> : null} Set goal</button>
      </div>
      {err && <div className="mt-1 text-[11px] text-warn">{err}</div>}
      {spec && (
        <div className="mt-2 space-y-1.5">
          <div className="text-[11.5px] text-mute">{spec.spec.summary}</div>
          <div className="flex flex-wrap gap-1">
            {spec.spec.objectives.map((o) => (
              <span key={o.metric} className="rounded-md bg-panel2 px-1.5 py-0.5 text-[10.5px]">{o.direction === 'max' ? '↑' : '↓'} {o.metric} <b className="num">×{o.weight}</b></span>
            ))}
            {spec.spec.constraints.map((c) => (
              <span key={c.metric + c.op} className="rounded-md border border-warn/40 px-1.5 py-0.5 text-[10.5px] text-warn">{c.note || `${c.metric} ${c.op} ${c.value}`}</span>
            ))}
          </div>
        </div>
      )}
    </Panel>
  );
}

// ---------------------------------------------------------------- evolution tree

function EvolutionTree() {
  const designs = useLab((s) => s.designs);
  const results = useLab((s) => s.results);
  const mc = useLab((s) => s.mc);
  const selected = useLab((s) => s.selectedId);
  const goals = useLab((s) => s.goals);
  const score = useLab((s) => s.score);
  void goals;
  const layout = useMemo(() => {
    const byId = new Map(designs.map((d) => [d.id, d]));
    const depth = (id: string, seen = 0): number => {
      const d = byId.get(id);
      return !d || !d.parentId || !byId.has(d.parentId) || seen > 30 ? 0 : 1 + depth(d.parentId, seen + 1);
    };
    const cols = new Map<number, string[]>();
    for (const d of designs) {
      const k = depth(d.id);
      cols.set(k, [...(cols.get(k) ?? []), d.id]);
    }
    const W = 150, H = 46, gx = 46, gy = 12;
    const pos = new Map<string, { x: number; y: number }>();
    for (const [k, ids] of cols) ids.forEach((id, i) => pos.set(id, { x: 10 + k * (W + gx), y: 10 + i * (H + gy) }));
    const maxRows = Math.max(...[...cols.values()].map((c) => c.length));
    return { pos, W, H, width: 20 + cols.size * (W + gx), height: 20 + maxRows * (H + gy) };
  }, [designs]);
  return (
    <div className="h-full overflow-auto">
      <svg width={layout.width} height={layout.height} className="block">
        {designs.map((d) => {
          const a = d.parentId ? layout.pos.get(d.parentId) : null;
          const b = layout.pos.get(d.id)!;
          if (!a) return null;
          const x1 = a.x + layout.W, y1 = a.y + layout.H / 2, x2 = b.x, y2 = b.y + layout.H / 2;
          return <motion.path key={`e-${d.id}`} initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} d={`M${x1},${y1} C${x1 + 24},${y1} ${x2 - 24},${y2} ${x2},${y2}`} fill="none" stroke="#39404b" strokeWidth={1.5} />;
        })}
        {designs.map((d) => {
          const p = layout.pos.get(d.id)!;
          const r = results[d.id];
          const sc = r ? score(d.id) : null;
          const hit = r?.metrics.success === 1;
          const col = AUTHOR_COLOR[d.author] ?? '#c9ced6';
          return (
            <motion.g key={d.id} initial={{ opacity: 0, scale: 0.85 }} animate={{ opacity: 1, scale: 1, x: p.x, y: p.y }} transition={{ type: 'spring', stiffness: 260, damping: 24 }} className="cursor-pointer" onClick={() => useLab.getState().select(d.id)} onDoubleClick={() => { useLab.getState().select(d.id); useLab.getState().setTab('prove'); }}>
              <rect width={layout.W} height={layout.H} rx={9} fill={selected === d.id ? '#232830' : '#171b21'} stroke={selected === d.id ? '#ff6a2b' : col + '66'} strokeWidth={selected === d.id ? 1.6 : 1} />
              <rect width={3} height={layout.H - 14} x={0} y={7} rx={1.5} fill={col} />
              <text x={10} y={17} fontSize={11.5} fill="#e9ecf1" fontWeight={600}>{d.label}</text>
              <text x={10 + d.label.length * 7.5 + 4} y={17} fontSize={10.5} fill="#8a919c">{d.name.length > 16 ? d.name.slice(0, 15) + '…' : d.name}</text>
              <text x={10} y={34} fontSize={10.5} fill="#8a919c" className="num">
                {r ? `${formatMetric('range', r.metrics.range)} · ${sc !== null ? (sc * 100).toFixed(0) : '–'}` : 'not simulated'}
                {mc[d.id] ? ` · MC ${(mc[d.id]!.pSuccess * 100).toFixed(0)}%` : ''}
              </text>
              {r && <circle cx={layout.W - 10} cy={11} r={3.5} fill={hit ? '#43d08a' : r.metrics.tipped ? '#ff4d5e' : '#5b626d'} />}
            </motion.g>
          );
        })}
      </svg>
    </div>
  );
}

// ---------------------------------------------------------------- team

function taskFor(role: AgentRole, prev: { role: AgentRole; summary: string; recommend: string[] }[]) {
  const s = useLab.getState();
  const lines = s.designs.map((d) => {
    const r = s.results[d.id];
    return `- ${d.id} ${d.label} "${d.name}" (${d.concept}, by ${d.author})${r ? `: range ${formatMetric('range', r.metrics.range)}, miss ${formatMetric('targetError', r.metrics.targetError)}, blanket opened ${formatMetric('coverage', r.metrics.coverage)}, tilt ${formatMetric('maxTilt', r.metrics.maxTilt)}, min SF ${formatMetric('minSafetyFactor', r.metrics.minSafetyFactor)}` : ''}`;
  });
  return `Goal: ${s.goalText}\nTarget distance: ${s.goals.target} m.\nExisting iterations (simulated):\n${lines.join('\n')}\n${prev.map((p) => `\n${ROLE_INFO[p.role].label} said: ${p.summary} (recommends ${p.recommend.join(', ') || 'nothing'})`).join('')}\nYour turn as ${ROLE_INFO[role].label}.`;
}

function Feed() {
  const feed = useLab((s) => s.agentFeed);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end', behavior: 'smooth' });
  }, [feed.length]);
  if (!feed.length) return <Empty>Press “Run the team”. The Inventor proposes, the Engineer tunes, the Critic attacks — every claim is a simulation.</Empty>;
  return (
    <div className="space-y-1.5">
      <AnimatePresence initial={false}>
        {feed.map((e: AgentEvent, i) => (
          <motion.div key={i} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="flex gap-2 text-[12px]">
            <span className="mt-[3px] h-2 w-2 shrink-0 rounded-full" style={{ background: ROLE_INFO[e.role].color }} />
            <div className="min-w-0">
              {e.kind === 'thought' && <span className="text-ink">{e.text}</span>}
              {e.kind === 'tool' && <span className="rounded bg-panel2 px-1.5 py-0.5 font-mono text-[11px] text-mute">▸ {e.text}</span>}
              {e.kind === 'result' && (
                <span className={`block whitespace-pre-wrap font-mono text-[10.5px] ${e.isError ? 'text-bad' : 'text-dim'}`}>
                  {e.designId ? <button className="text-accent underline" onClick={() => useLab.getState().select(e.designId!)}>{e.designId}</button> : null} {e.text.length > 420 ? e.text.slice(0, 420) + '…' : e.text}
                </span>
              )}
              {e.kind === 'finish' && <span className="block rounded-lg border border-line bg-panel2/50 px-2 py-1 text-ink"><b style={{ color: ROLE_INFO[e.role].color }}>{ROLE_INFO[e.role].label}:</b> {e.text}</span>}
              {e.kind === 'error' && <span className="text-bad">⚠ {e.text}</span>}
            </div>
          </motion.div>
        ))}
      </AnimatePresence>
      <div ref={end} />
    </div>
  );
}

function Team() {
  const running = useLab((s) => s.agentRunning);
  const ai = useLab((s) => s.aiStatus);
  const offline = useLab((s) => s.offline);
  const [mode, setMode] = useState<'live' | 'recorded' | null>(null);
  const [judge, setJudge] = useState<{ review: DesignReview; origin: string } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [phase, setPhase] = useState<AgentRole | 'judge' | null>(null);
  const cancel = useRef({ cancelled: false });
  const live = ai.available && !offline;
  useDemo({ 'imagine:team': () => run(), 'imagine:stop': () => { cancel.current.cancelled = true; } });

  const run = async () => {
    const st = useLab.getState();
    st.clearAgents();
    st.setAgentRunning(true);
    setJudge(null);
    setErr(null);
    cancel.current = { cancelled: false };
    const recorded = cached<Record<AgentRole, RecordedAgent>>('agents', 'example-run');
    const useLive = live;
    setMode(useLive ? 'live' : 'recorded');
    if (!useLive && !recorded) {
      setErr('No API key on the server and no recorded run — run `ant auth login` or set ANTHROPIC_API_KEY.');
      st.setAgentRunning(false);
      return;
    }
    const prev: { role: AgentRole; summary: string; recommend: string[] }[] = [];
    const created: string[] = [];
    try {
      for (const role of ['inventor', 'engineer', 'critic'] as AgentRole[]) {
        if (cancel.current.cancelled) break;
        setPhase(role);
        const exec = makeExecutor(role);
        const out = useLive
          ? await runAgent({ role, task: taskFor(role, prev), step: (r, m) => agentStepCall(r, m), exec, onEvent: (e) => useLab.getState().pushAgent(e), maxTurns: 10, signal: cancel.current })
          : await replayAgent(recorded![role], exec, (e) => useLab.getState().pushAgent(e), 350, cancel.current);
        prev.push({ role, summary: out.summary, recommend: out.recommend });
        created.push(...out.designs);
        if (out.stopped === 'error' || out.stopped === 'refusal') { setErr(`${ROLE_INFO[role].label}: ${out.summary}`); break; }
      }
      if (cancel.current.cancelled) return;
      // Judge
      setPhase('judge');
      const s = useLab.getState();
      const finalists = [...new Set([...prev.flatMap((p) => p.recommend), ...s.designs.filter((d) => d.author === 'human').map((d) => d.id)])].filter((id) => s.designs.some((d) => d.id === id));
      await Promise.all(finalists.map((id) => s.ensureResult(id)));
      let review: DesignReview, origin = 'rule';
      if (useLive) {
        const cands = finalists.map((id) => {
          const d = s.designs.find((x) => x.id === id)!;
          const r = useLab.getState().results[id]!;
          const m = useLab.getState().mc[id];
          return { id, label: d.label, name: d.name, concept: d.concept, metrics: Object.fromEntries(['range', 'targetError', 'coverage', 'maxTilt', 'tipped', 'minSafetyFactor', 'filamentGrams', 'stalled'].map((k) => [k, r.metrics[k]])), monteCarlo: m ? { n: m.n, pSuccess: m.pSuccess, pTip: m.pTip, pPartFailure: m.pPartFailure } : null, score: useLab.getState().score(id) };
        });
        const env = await aiCall<DesignReview>('review', { goals: { text: s.goalText, ...s.goals }, candidates: cands });
        if (env.ok && env.data) { review = env.data; origin = env.origin; }
        else review = judgeByRule(finalists);
      } else review = judgeByRule(finalists);
      setJudge({ review, origin });
      if (review.winnerId && s.designs.some((d) => d.id === review.winnerId)) {
        s.select(review.winnerId);
        s.setCompare([review.winnerId, ...finalists.filter((x) => x !== review.winnerId)].slice(0, 3));
      }
      void created;
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setPhase(null);
      useLab.getState().setAgentRunning(false);
    }
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <Panel
        title={
          <span className="flex items-center gap-3">
            Agent team
            {(['inventor', 'engineer', 'critic', 'judge'] as const).map((r) => (
              <span key={r} className={`inline-flex items-center gap-1 normal-case tracking-normal ${phase === r ? 'text-ink' : ''}`} title={ROLE_INFO[r].job}>
                <span className="h-2 w-2 rounded-full" style={{ background: ROLE_INFO[r].color, boxShadow: phase === r ? `0 0 8px ${ROLE_INFO[r].color}` : 'none' }} />
                {ROLE_INFO[r].label}
              </span>
            ))}
          </span>
        }
        right={
          <span className="flex items-center gap-2">
            {mode && <SourceBadge source={mode === 'live' ? 'ai_estimate' : 'cache'} />}
            {running ? <button className="btn" onClick={() => (cancel.current.cancelled = true)}>Stop</button> : null}
            <button className="btn btn-accent" disabled={running} onClick={run}>{running ? <><Spinner /> {phase ? ROLE_INFO[phase].label : ''}…</> : 'Run the team'}</button>
          </span>
        }
        className="min-h-0 flex-1"
      >
        <div className="h-full overflow-y-auto pr-1">
          {mode === 'recorded' && <div className="mb-2 rounded-lg bg-panel2/60 px-2.5 py-1.5 text-[11px] text-mute">No live Claude connection — replaying a recorded set of proposals. Every simulation, Monte Carlo and printability check below is running live in your browser.</div>}
          <Feed />
          {err && <div className="mt-2"><ErrorBox error={err} /></div>}
        </div>
      </Panel>
      {judge && (
        <Panel title="Judge" right={<SourceBadge source={prov(judge.origin)} />} className="max-h-[46%] min-h-0">
          <div className="h-full overflow-y-auto pr-1">
          <p className="text-[12.5px]">{judge.review.review}</p>
          <ol className="mt-2 space-y-1 text-[12px]">
            {judge.review.ranking.map((r, i) => {
              const d = useLab.getState().designs.find((x) => x.id === r.designId);
              return (
                <li key={r.designId} className={`flex gap-2 rounded-md px-1.5 py-1 ${i === 0 ? 'bg-good/10' : ''}`}>
                  <span className="num w-4 text-mute">{i + 1}</span>
                  <button className="shrink-0 font-medium text-accent" onClick={() => useLab.getState().select(r.designId)}>{d?.label ?? r.designId}</button>
                  <span className="text-mute">{r.rationale}</span>
                </li>
              );
            })}
          </ol>
          <div className="mt-2 flex gap-2">
            <button className="btn btn-accent" onClick={() => useLab.getState().setTab('prove')}>Prove the winner →</button>
          </div>
          </div>
        </Panel>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- ask why

function partialAnswer(json: string): string {
  const m = /"answer"\s*:\s*"((?:[^"\\]|\\.)*)/.exec(json);
  if (!m) return '';
  try {
    return JSON.parse(`"${m[1]!.replace(/\\$/, '')}"`) as string;
  } catch {
    return m[1]!.replace(/\\n/g, '\n').replace(/\\"/g, '"');
  }
}

const SUGGESTED = 'Why does V4 hit the target when V1 fell short?';

function Ask() {
  const [q, setQ] = useState(SUGGESTED);
  const [stream, setStream] = useState('');
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<{ data?: AskAnswer; origin: string; error?: string } | null>(null);
  const ask = async () => {
    setBusy(true);
    setStream('');
    setRes(null);
    const s = useLab.getState();
    await Promise.all(s.designs.map((d) => s.ensureResult(d.id)));
    const st = useLab.getState();
    const designs = st.designs.map((d) => {
      const r = st.results[d.id];
      return { id: d.id, label: d.label, name: d.name, concept: d.concept, author: d.author, parentId: d.parentId, changeSummary: d.changeSummary, metrics: r ? Object.fromEntries(['range', 'targetError', 'launchSpeed', 'launchAngle', 'coverage', 'maxTilt', 'minSafetyFactor', 'storedEnergy', 'payloadEnergy', 'efficiency', 'filamentGrams'].map((k) => [k, r.metrics[k]])) : null, monteCarlo: st.mc[d.id] ? { pSuccess: st.mc[d.id]!.pSuccess } : null };
    });
    let acc = '';
    const env = await aiCall<AskAnswer>('ask', { question: q, designs, selectedId: st.selectedId }, 'ask', (d) => { acc += d; setStream(partialAnswer(acc)); }, q);
    setRes({ data: env.data, origin: env.origin, error: env.ok ? undefined : env.error });
    setBusy(false);
  };
  const text = res?.data?.answer ?? stream;
  return (
    <Panel title="Ask why" right={res?.data ? <SourceBadge source={prov(res.origin)} /> : null}>
      <div className="flex gap-2">
        <input className="input min-w-0 flex-1" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && !busy && ask()} />
        <MicButton onText={(t) => setQ(t)} label="" />
        <button className="btn btn-accent" disabled={busy || !q.trim()} onClick={ask}>{busy ? <Spinner /> : 'Ask'}</button>
      </div>
      {(text || busy) && (
        <p className="mt-2 whitespace-pre-wrap text-[12.5px] leading-relaxed">
          {text}
          {busy && <motion.span animate={{ opacity: [1, 0, 1] }} transition={{ repeat: Infinity, duration: 0.8 }}>▍</motion.span>}
        </p>
      )}
      {res?.data && (
        <div className="mt-2 flex flex-wrap gap-1">
          {res.data.citations.map((c, i) => (
            <button key={i} className="inline-flex items-center gap-1 rounded-md bg-panel2 px-1.5 py-0.5 text-[10.5px] hover:bg-line" onClick={() => useLab.getState().select(c.designId)}>
              {c.designId} · {c.metric} <b className="num">{formatMetric(c.metric, c.value)}</b> <SourceBadge source={c.source} />
            </button>
          ))}
          {res.data.compare.length > 1 && (
            <button className="btn ml-auto" onClick={() => { const s = useLab.getState(); s.setCompare(res.data!.compare); s.setTab('prove'); }}>Compare {res.data.compare.join(' vs ')} →</button>
          )}
        </div>
      )}
      {res?.error && <div className="mt-2"><ErrorBox error={res.error} /></div>}
    </Panel>
  );
}

export function ImagineView() {
  return (
    <div className="grid min-h-0 flex-1 grid-cols-[340px_1fr_1fr] gap-3">
      <div className="flex min-h-0 flex-col gap-3 overflow-y-auto pr-1 [&>*]:shrink-0">
        <GoalsPanel />
        <Ask />
      </div>
      <Team />
      <Panel title="Evolution tree" right={<span className="text-[11px] text-mute">click to select · double-click to prove</span>} className="min-h-0">
        <EvolutionTree />
      </Panel>
    </div>
  );
}
