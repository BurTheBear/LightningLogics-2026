import { PARAM_BY_KEY, clamp, paramsFor, type DesignFile, type GoalSpec, type Metrics, type MonteCarloSummary } from '@lab/schema';
import { buildMechanism } from './concepts';
import { simulate } from './engine';

export interface Goals {
  weights: { accuracy: number; coverage: number; stability: number; structure: number; mass: number; reliability: number; range: number };
  constraints: GoalSpec['constraints'];
  target: number;
}

export const DEFAULT_GOALS: Goals = {
  weights: { accuracy: 3, coverage: 1, stability: 2, structure: 2, mass: 1, reliability: 2, range: 0 },
  constraints: [],
  target: 3,
};

export interface ScoreBreakdown {
  score: number;
  parts: Record<string, number>;
  violations: string[];
}

export function scoreDesign(m: Metrics, goals: Goals = DEFAULT_GOALS, mc?: MonteCarloSummary | null): ScoreBreakdown {
  const deg30 = Math.PI / 6;
  const parts: Record<string, number> = {
    accuracy: Number.isFinite(m.targetError) ? Math.exp(-(((m.targetError ?? 9) / 0.8) ** 2)) : 0,
    range: Number.isFinite(m.range) ? clamp((m.range ?? 0) / Math.max(goals.target, 0.5), 0, 1.2) / 1.2 : 0,
    coverage: Number.isFinite(m.coverage) ? (m.coverage as number) : 0.5,
    stability: m.tipped ? 0 : clamp(1 - (m.maxTilt ?? 0) / deg30, 0, 1),
    structure: Number.isFinite(m.minSafetyFactor) ? clamp(((m.minSafetyFactor as number) - 0.5) / 1.5, 0, 1) : 0.5,
    mass: clamp(1 - ((m.filamentGrams ?? 0.3) * 1000 - 150) / 350, 0, 1),
    reliability: mc ? mc.pSuccess : m.success ? 0.8 : 0.1,
  };
  let num = 0, den = 0;
  for (const [k, w] of Object.entries(goals.weights)) {
    num += w * (parts[k] ?? 0);
    den += w;
  }
  let score = den > 0 ? num / den : 0;
  if (m.stalled) score *= 0.2;
  const violations: string[] = [];
  for (const c of goals.constraints) {
    const v = c.metric === 'filamentGrams' ? (m.filamentGrams ?? 0) * 1000 : m[c.metric];
    if (v === undefined || !Number.isFinite(v)) continue;
    const ok = c.op === '<=' ? v <= c.value : v >= c.value;
    if (!ok) {
      violations.push(`${c.metric} ${c.op} ${c.value} (got ${v.toFixed(3)})`);
      score *= 0.5;
    }
  }
  return { score, parts, violations };
}

/** Convert a GoalSpec (from natural language) into scoring goals. */
export function goalsFromSpec(spec: GoalSpec, base: Goals = DEFAULT_GOALS): Goals {
  const w = { ...base.weights };
  for (const o of spec.objectives) {
    const map: Record<string, keyof Goals['weights']> = { range: 'range', targetError: 'accuracy', accuracy: 'accuracy', coverage: 'coverage', maxTilt: 'stability', tipped: 'stability', minSafetyFactor: 'structure', filamentGrams: 'mass', success: 'reliability', pSuccess: 'reliability' };
    const key = map[o.metric];
    if (key) w[key] = o.weight;
  }
  return { ...base, weights: w, constraints: spec.constraints };
}

// ---------------------------------------------------------------- calibration

export interface MeasuredTest {
  /** seconds, video time base */
  t: number[];
  /** absolute arm angle (rad) from the tracked marker */
  armAngle: number[];
  /** payload centroid path (m) */
  payload: { t: number; x: number; y: number }[];
  /** measured release time in the video time base */
  releaseT: number;
  fps: number;
}

export function calibratableKeys(d: DesignFile): string[] {
  return paramsFor(d.concept).filter((p) => p.calibratable).map((p) => p.key);
}

/** Apply log-multipliers x to the chosen parameters. */
export function applyMultipliers(d: DesignFile, keys: string[], x: number[]): DesignFile {
  const params = { ...d.params };
  keys.forEach((k, i) => {
    const def = PARAM_BY_KEY[k];
    if (!def || params[k] === undefined) return;
    const v = params[k]! * Math.exp(x[i] ?? 0);
    params[k] = clamp(v, def.min, def.max);
  });
  return { ...d, params };
}

export interface CalibrationEval {
  cost: number;
  /** RMS arm-angle error as a fraction of the measured swing */
  errorPct: number;
  simT: number[];
  simAngle: number[];
  simPayload: { t: number; x: number; y: number }[];
  offset: number;
}

/** Compare a simulation of design d against measured video data (aligned at release). */
export function evaluateAgainst(d: DesignFile, measured: MeasuredTest): CalibrationEval {
  const r = simulate(buildMechanism(d), { payloadModel: 'point', record: true, recordHz: 240 });
  const tr = r.trace!;
  const st = Array.from(tr.channels.t!), sa = Array.from(tr.channels.armAngle!);
  const relEv = r.events.find((e) => e.kind === 'latch-release' || e.kind === 'cord-cut' || e.kind === 'cam-drop' || e.kind === 'latch-engage');
  const simRel = relEv?.t ?? 0;
  const offset = measured.releaseT - simRel;
  const interp = (ts: number[], ys: number[], t: number) => {
    if (t <= ts[0]!) return ys[0]!;
    if (t >= ts[ts.length - 1]!) return ys[ys.length - 1]!;
    let lo = 0, hi = ts.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (ts[mid]! <= t) lo = mid; else hi = mid;
    }
    const f = (t - ts[lo]!) / (ts[hi]! - ts[lo]!);
    return ys[lo]! + f * (ys[hi]! - ys[lo]!);
  };
  let se = 0, n = 0;
  const swing = Math.max(...measured.armAngle) - Math.min(...measured.armAngle) || 1;
  for (let i = 0; i < measured.t.length; i++) {
    const tm = measured.t[i]!;
    if (tm < measured.releaseT - 0.05 || tm > measured.releaseT + 0.45) continue;
    const e = interp(st, sa, tm - offset) - measured.armAngle[i]!;
    se += e * e;
    n++;
  }
  const angRms = Math.sqrt(se / Math.max(1, n)) / swing;
  // payload path error (normalised by measured range)
  const px = Array.from(tr.channels.payX!), py = Array.from(tr.channels.payY!);
  let pe = 0, pn = 0;
  const reach = Math.max(0.3, ...measured.payload.map((p) => Math.abs(p.x)));
  for (const p of measured.payload) {
    const tt = p.t - offset;
    pe += (interp(st, px, tt) - p.x) ** 2 + (interp(st, py, tt) - p.y) ** 2;
    pn++;
  }
  const pathRms = Math.sqrt(pe / Math.max(1, pn)) / reach;
  return {
    cost: angRms + pathRms,
    errorPct: 0.5 * (angRms + pathRms),
    simT: st.map((t) => t + offset),
    simAngle: sa,
    simPayload: st.map((t, i) => ({ t: t + offset, x: px[i]!, y: py[i]! })),
    offset,
  };
}
