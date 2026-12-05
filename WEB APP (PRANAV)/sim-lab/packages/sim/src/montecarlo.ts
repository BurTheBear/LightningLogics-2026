import { PARAM_BY_KEY, clamp, type DesignFile, type Mechanism, type Metrics, type MonteCarloSummary, type Vec3 } from '@lab/schema';
import { buildMechanism } from './concepts';
import { simulate } from './engine';

/** Deterministic PRNG (mulberry32). */
export function rng(seed: number) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const gauss = () => {
    const u = Math.max(next(), 1e-12), v = next();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  };
  return { next, gauss };
}

export interface McSample {
  i: number;
  design: DesignFile;
  wind: Vec3;
  groundFriction: number;
}

export const MC_ASSUMPTIONS = [
  'Each toleranced parameter varies independently, normally distributed with its rated 1σ.',
  'Wind: 1σ = 0.6 m/s lateral, 0.4 m/s along the throw (indoor drafts / outdoor breeze).',
  'Floor friction varies ±15 % (1σ).',
  'Point-mass blanket (no cloth) for batch speed.',
];

/** Draw the i-th Monte Carlo variant of a design (deterministic for (seed, i)). */
export function perturb(design: DesignFile, seed: number, i: number): McSample {
  const r = rng(seed * 1000003 + i * 7919);
  const params = { ...design.params };
  for (const [k, v] of Object.entries(params)) {
    const def = PARAM_BY_KEY[k];
    if (!def?.tolerance) continue;
    params[k] = clamp(v * (1 + def.tolerance * r.gauss()), def.min, def.max);
  }
  return {
    i,
    design: { ...design, params },
    wind: [0.4 * r.gauss(), 0, 0.6 * r.gauss()],
    groundFriction: 0.6 * (1 + 0.15 * r.gauss()),
  };
}

export interface McRun {
  i: number;
  x: number;
  z: number;
  success: boolean;
  stalled: boolean;
  tipped: boolean;
  partFailure: boolean;
  metrics: Metrics;
}

export function runSample(s: McSample, meshes: Mechanism['meshes'] = {}): McRun {
  const mech = buildMechanism(s.design, meshes);
  mech.env = { ...mech.env, wind: s.wind, groundFriction: s.groundFriction };
  const r = simulate(mech, { payloadModel: 'point', record: false });
  const m = r.metrics;
  return {
    i: s.i,
    x: r.landing?.x ?? NaN,
    z: r.landing?.z ?? NaN,
    success: m.success === 1,
    stalled: m.stalled === 1,
    tipped: m.tipped === 1,
    partFailure: (m.minSafetyFactor ?? 2) < 1,
    metrics: m,
  };
}

export function summarizeMonteCarlo(runs: McRun[], seed: number): MonteCarloSummary {
  const ok = runs.filter((r) => Number.isFinite(r.x));
  const n = runs.length;
  const mx = ok.reduce((s, r) => s + r.x, 0) / Math.max(1, ok.length);
  const mz = ok.reduce((s, r) => s + r.z, 0) / Math.max(1, ok.length);
  let sxx = 0, szz = 0, sxz = 0;
  for (const r of ok) {
    sxx += (r.x - mx) ** 2;
    szz += (r.z - mz) ** 2;
    sxz += (r.x - mx) * (r.z - mz);
  }
  const d = Math.max(1, ok.length - 1);
  sxx /= d; szz /= d; sxz /= d;
  // 95 % ellipse: eigenvalues of the covariance × χ²₂(0.95) = 5.991
  const tr = sxx + szz, det = sxx * szz - sxz * sxz;
  const l1 = tr / 2 + Math.sqrt(Math.max(0, (tr * tr) / 4 - det));
  const l2 = tr / 2 - Math.sqrt(Math.max(0, (tr * tr) / 4 - det));
  const angle = 0.5 * Math.atan2(2 * sxz, sxx - szz);
  const ranges = ok.map((r) => r.metrics.range ?? NaN).filter(Number.isFinite);
  const meanRange = ranges.reduce((s, x) => s + x, 0) / Math.max(1, ranges.length);
  const stdRange = Math.sqrt(ranges.reduce((s, x) => s + (x - meanRange) ** 2, 0) / Math.max(1, ranges.length - 1));
  const worst: Record<string, number> = {};
  for (const k of ['minSafetyFactor', 'maxTilt', 'targetError', 'range']) {
    const vals = runs.map((r) => r.metrics[k]).filter((v): v is number => Number.isFinite(v));
    if (!vals.length) continue;
    worst[k] = k === 'minSafetyFactor' || k === 'range' ? Math.min(...vals) : Math.max(...vals);
  }
  return {
    n,
    pSuccess: runs.filter((r) => r.success).length / n,
    pStall: runs.filter((r) => r.stalled).length / n,
    pTip: runs.filter((r) => r.tipped).length / n,
    pPartFailure: runs.filter((r) => r.partFailure).length / n,
    meanRange,
    stdRange,
    landing: ok.map((r) => [r.x, r.z] as [number, number]),
    ellipse: { cx: mx, cz: mz, a: Math.sqrt(5.991 * Math.max(l1, 0)), b: Math.sqrt(5.991 * Math.max(l2, 0)), angle },
    worst,
    seed,
  };
}

/** Single-threaded Monte Carlo (Node / tests / agents). The web app fans samples out to workers. */
export function monteCarlo(design: DesignFile, n: number, seed = 1, meshes: Mechanism['meshes'] = {}): MonteCarloSummary {
  const runs: McRun[] = [];
  for (let i = 0; i < n; i++) runs.push(runSample(perturb(design, seed, i), meshes));
  return summarizeMonteCarlo(runs, seed);
}
