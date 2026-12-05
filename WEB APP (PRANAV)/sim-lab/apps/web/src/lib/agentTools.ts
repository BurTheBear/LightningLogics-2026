import { DesignFile, defaultParams, normalizeDesign, formatMetric, PARAM_BY_KEY, type DesignReview } from '@lab/schema';
import { scoreDesign } from '@lab/sim';
import type { ToolExecutor, AgentRole } from '@lab/agents';
import { useLab } from './store';

const KEY_METRICS = ['range', 'targetError', 'coverage', 'maxTilt', 'tipped', 'minSafetyFactor', 'launchSpeed', 'stalled', 'filamentGrams'];
const BED = 0.256;
/** Lying flat on its largest face, straight or diagonally across a square bed. */
export function fitsBed(size: number[], bed = BED) {
  const [a, b, c] = [...size].sort((x, y) => y - x) as [number, number, number];
  if (c > bed) return false;
  return (a <= bed && b <= bed) || (a + b) / Math.SQRT2 <= bed;
}

function summarize(id: string) {
  const s = useLab.getState();
  const r = s.results[id];
  const d = s.designs.find((x) => x.id === id);
  if (!r || !d) return `${id}: no result`;
  const weakest = [...r.stresses].sort((a, b) => a.safetyFactor - b.safetyFactor)[0];
  return `${id} (${d.label} ${d.name}, ${d.concept}) [simulated]: ${KEY_METRICS.map((k) => `${k}=${formatMetric(k, r.metrics[k])}`).join(', ')}; weakest part ${weakest ? `${weakest.name} SF ${weakest.safetyFactor.toFixed(2)}` : 'n/a'}; score ${((s.score(id) ?? 0) * 100).toFixed(0)}/100`;
}

/** Executes agent tool calls against the real app state: designs go into the timeline, sims run in the workers. */
export function makeExecutor(role: AgentRole): ToolExecutor {
  return async (name, input) => {
    const st = useLab.getState();
    const i = input as Record<string, unknown>;
    if (name === 'propose_design') {
      const parent = i.parentId ? st.designs.find((d) => d.id === i.parentId) : undefined;
      if (i.parentId && !parent) return { text: `Unknown parentId ${String(i.parentId)}. Existing ids: ${st.designs.map((d) => d.id).join(', ')}`, isError: true };
      const concept = i.concept as DesignFile['concept'];
      const base = parent && parent.concept === concept ? parent.params : { ...defaultParams(concept), targetDistance: st.goals.target };
      const unknown = Object.keys(i.params as object).filter((k) => !PARAM_BY_KEY[k]);
      let id = typeof i.id === 'string' ? i.id : `${role.slice(0, 3)}-${Date.now().toString(36)}`;
      while (st.designs.some((d) => d.id === id)) id = `${id}′`;
      const d = normalizeDesign(DesignFile.parse({ id, name: String(i.name), concept, parentId: parent?.id ?? null, params: { ...base, ...(i.params as Record<string, number>) }, author: role, changeSummary: String(i.rationale ?? '') }));
      const clamped = Object.entries(i.params as Record<string, number>).filter(([k, v]) => d.params[k] !== undefined && Math.abs(d.params[k]! - v) > 1e-9);
      const newId = st.addDesign(d);
      return { designId: newId, text: `Created ${newId}${parent ? ` from ${parent.id}` : ''}.${clamped.length ? ` Clamped to bounds: ${clamped.map(([k]) => `${k}=${d.params[k]}`).join(', ')}.` : ''}${unknown.length ? ` Ignored unknown parameters: ${unknown.join(', ')}.` : ''}` };
    }
    if (name === 'run_sim') {
      const id = String(i.designId);
      if (!st.designs.some((d) => d.id === id)) return { text: `Unknown design ${id}.`, isError: true };
      await st.ensureResult(id);
      return { text: summarize(id) };
    }
    if (name === 'get_metrics') {
      const ids = (i.designIds as string[]).filter((id) => st.designs.some((d) => d.id === id));
      await Promise.all(ids.map((id) => st.ensureResult(id)));
      return { text: ids.map(summarize).join('\n') || 'No such designs.' };
    }
    if (name === 'run_monte_carlo') {
      const id = String(i.designId);
      if (!st.designs.some((d) => d.id === id)) return { text: `Unknown design ${id}.`, isError: true };
      const n = Math.min(300, Math.max(20, Number(i.n ?? 100)));
      const s = await st.runMonteCarlo(id, n);
      if (!s) return { text: 'Monte Carlo failed.', isError: true };
      return { text: `${id} Monte Carlo ×${s.n} [simulated, folded-bundle payload]: P(hit target)=${(s.pSuccess * 100).toFixed(0)}%, P(tip)=${(s.pTip * 100).toFixed(0)}%, P(stall)=${(s.pStall * 100).toFixed(0)}%, P(part failure)=${(s.pPartFailure * 100).toFixed(0)}%, range ${s.meanRange.toFixed(2)} ± ${s.stdRange.toFixed(2)} m` };
    }
    if (name === 'check_printability') {
      const id = String(i.designId);
      const r = await st.ensureResult(id);
      if (!r) return { text: `Unknown design ${id}.`, isError: true };
      const issues: string[] = [];
      for (const b of r.bodies)
        for (const p of b.parts) {
          if (!p.printed) continue;
          const sz = p.shape.kind === 'box' ? p.shape.size : p.shape.kind === 'cylinder' ? [p.shape.radius * 2, p.shape.length, p.shape.radius * 2] : null;
          if (sz && !fitsBed(sz)) issues.push(`${p.name} (${[...sz].sort((a, b) => b - a).map((v) => (v * 1000).toFixed(0)).join('×')} mm) needs splitting`);
        }
      const m = r.metrics;
      return { text: `${id} printability [simulated estimate]: ${issues.length ? `does NOT fit — ${issues.join('; ')}` : 'all printed parts fit a 256 mm bed'}; filament ${formatMetric('filamentGrams', m.filamentGrams)}, print time ${formatMetric('printHours', m.printHours)}, material ${formatMetric('cost', m.cost)}.` };
    }
    return { text: `Unknown tool ${name}`, isError: true };
  };
}

/** Deterministic Judge used offline: ranks by the app's own score (simulation + Monte Carlo). */
export function judgeByRule(ids: string[]): DesignReview {
  const s = useLab.getState();
  const rows = ids
    .map((id) => ({ id, d: s.designs.find((x) => x.id === id), r: s.results[id], mc: s.mc[id] }))
    .filter((x) => x.d && x.r)
    .map((x) => ({ ...x, b: scoreDesign(x.r!.metrics, s.goals, x.mc) }))
    .sort((a, b) => b.b.score - a.b.score);
  const ranking = rows.map((x) => ({
    designId: x.id,
    rationale: `score ${(x.b.score * 100).toFixed(0)} — miss ${formatMetric('targetError', x.r!.metrics.targetError)}, blanket opened ${formatMetric('coverage', x.r!.metrics.coverage)}, min SF ${formatMetric('minSafetyFactor', x.r!.metrics.minSafetyFactor)}${x.mc ? `, P(hit) ${(x.mc.pSuccess * 100).toFixed(0)}% over ${x.mc.n} runs` : ', no Monte Carlo'}${x.b.violations.length ? `; violates ${x.b.violations.join(', ')}` : ''}.`,
  }));
  const w = rows[0];
  return {
    winnerId: w?.id ?? '',
    ranking,
    review: w ? `Ranked by the deterministic score (goal weights × simulated metrics, Monte Carlo success where available). ${w.d!.label} ${w.d!.name} leads.` : 'Nothing to rank yet.',
  };
}
