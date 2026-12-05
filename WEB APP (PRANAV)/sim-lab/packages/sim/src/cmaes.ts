import { rng } from './montecarlo';

/**
 * Compact CMA-ES (Hansen 2016 tutorial) for small dimensional problems (n ≤ ~10).
 * Ask/tell interface so the caller can evaluate candidates in parallel (web workers).
 */
export class CMAES {
  readonly n: number;
  readonly lambda: number;
  readonly mu: number;
  private weights: number[];
  private mueff: number;
  private cc: number;
  private cs: number;
  private c1: number;
  private cmu: number;
  private damps: number;
  private chiN: number;
  mean: number[];
  sigma: number;
  private C: number[][];
  private B: number[][];
  private D: number[];
  private pc: number[];
  private ps: number[];
  private rand: ReturnType<typeof rng>;
  generation = 0;
  best: { x: number[]; f: number } = { x: [], f: Infinity };
  private lastZ: number[][] = [];

  constructor(x0: number[], sigma0: number, opts: { lambda?: number; seed?: number } = {}) {
    const n = x0.length;
    this.n = n;
    this.lambda = opts.lambda ?? 4 + Math.floor(3 * Math.log(n));
    this.mu = Math.floor(this.lambda / 2);
    const w = Array.from({ length: this.mu }, (_, i) => Math.log(this.mu + 0.5) - Math.log(i + 1));
    const sw = w.reduce((s, x) => s + x, 0);
    this.weights = w.map((x) => x / sw);
    this.mueff = 1 / this.weights.reduce((s, x) => s + x * x, 0);
    this.cc = (4 + this.mueff / n) / (n + 4 + (2 * this.mueff) / n);
    this.cs = (this.mueff + 2) / (n + this.mueff + 5);
    this.c1 = 2 / ((n + 1.3) ** 2 + this.mueff);
    this.cmu = Math.min(1 - this.c1, (2 * (this.mueff - 2 + 1 / this.mueff)) / ((n + 2) ** 2 + this.mueff));
    this.damps = 1 + 2 * Math.max(0, Math.sqrt((this.mueff - 1) / (n + 1)) - 1) + this.cs;
    this.chiN = Math.sqrt(n) * (1 - 1 / (4 * n) + 1 / (21 * n * n));
    this.mean = [...x0];
    this.sigma = sigma0;
    this.C = eye(n);
    this.B = eye(n);
    this.D = Array(n).fill(1);
    this.pc = Array(n).fill(0);
    this.ps = Array(n).fill(0);
    this.rand = rng(opts.seed ?? 42);
  }

  /** Sample λ candidates. */
  ask(): number[][] {
    this.lastZ = [];
    const out: number[][] = [];
    for (let k = 0; k < this.lambda; k++) {
      const z = Array.from({ length: this.n }, () => this.rand.gauss());
      this.lastZ.push(z);
      const y = this.B.map((row) => row.reduce((s, b, j) => s + b * this.D[j]! * z[j]!, 0));
      out.push(this.mean.map((m, i) => m + this.sigma * y[i]!));
    }
    return out;
  }

  /** Report fitness (lower is better) for the candidates returned by the last ask(). */
  tell(xs: number[][], fs: number[]) {
    const n = this.n;
    const idx = fs.map((f, i) => [f, i] as const).sort((a, b) => a[0] - b[0]).map((p) => p[1]);
    if (fs[idx[0]!]! < this.best.f) this.best = { x: [...xs[idx[0]!]!], f: fs[idx[0]!]! };
    const old = this.mean;
    const ys = idx.slice(0, this.mu).map((i) => xs[i]!.map((x, j) => (x - old[j]!) / this.sigma));
    const yw = Array(n).fill(0).map((_, j) => ys.reduce((s, y, k) => s + this.weights[k]! * y[j]!, 0));
    this.mean = old.map((m, j) => m + this.sigma * yw[j]!);
    // C^{-1/2} yw = B D^{-1} Bᵀ yw
    const bt = this.B[0]!.map((_, j) => this.B.reduce((s, row, i) => s + row[j]! * yw[i]!, 0));
    const dinv = bt.map((v, j) => v / this.D[j]!);
    const cinvYw = this.B.map((row) => row.reduce((s, b, j) => s + b * dinv[j]!, 0));
    const csn = Math.sqrt(this.cs * (2 - this.cs) * this.mueff);
    this.ps = this.ps.map((p, j) => (1 - this.cs) * p + csn * cinvYw[j]!);
    const psn = Math.hypot(...this.ps);
    const hsig = psn / Math.sqrt(1 - (1 - this.cs) ** (2 * (this.generation + 1))) / this.chiN < 1.4 + 2 / (n + 1) ? 1 : 0;
    const ccn = Math.sqrt(this.cc * (2 - this.cc) * this.mueff);
    this.pc = this.pc.map((p, j) => (1 - this.cc) * p + hsig * ccn * yw[j]!);
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) {
        let rankMu = 0;
        for (let k = 0; k < this.mu; k++) rankMu += this.weights[k]! * ys[k]![i]! * ys[k]![j]!;
        this.C[i]![j] = (1 - this.c1 - this.cmu) * this.C[i]![j]! + this.c1 * (this.pc[i]! * this.pc[j]! + (1 - hsig) * this.cc * (2 - this.cc) * this.C[i]![j]!) + this.cmu * rankMu;
      }
    this.sigma *= Math.exp((this.cs / this.damps) * (psn / this.chiN - 1));
    this.sigma = Math.min(this.sigma, 10);
    const { values, vectors } = symEig(this.C);
    this.D = values.map((v) => Math.sqrt(Math.max(v, 1e-20)));
    this.B = vectors;
    this.generation++;
  }
}

function eye(n: number): number[][] {
  return Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (i === j ? 1 : 0)));
}

/** Jacobi eigen-decomposition of a symmetric matrix; vectors are columns of the returned matrix. */
export function symEig(Ain: number[][]): { values: number[]; vectors: number[][] } {
  const n = Ain.length;
  const a = Ain.map((r) => [...r]);
  const v = eye(n);
  for (let sweep = 0; sweep < 100; sweep++) {
    let off = 0;
    for (let p = 0; p < n; p++) for (let q = p + 1; q < n; q++) off += a[p]![q]! ** 2;
    if (off < 1e-24) break;
    for (let p = 0; p < n; p++)
      for (let q = p + 1; q < n; q++) {
        const apq = a[p]![q]!;
        if (Math.abs(apq) < 1e-30) continue;
        const theta = (a[q]![q]! - a[p]![p]!) / (2 * apq);
        const t = Math.sign(theta || 1) / (Math.abs(theta) + Math.sqrt(theta * theta + 1));
        const c = 1 / Math.sqrt(t * t + 1), s = t * c;
        for (let k = 0; k < n; k++) {
          const akp = a[k]![p]!, akq = a[k]![q]!;
          a[k]![p] = c * akp - s * akq;
          a[k]![q] = s * akp + c * akq;
        }
        for (let k = 0; k < n; k++) {
          const apk = a[p]![k]!, aqk = a[q]![k]!;
          a[p]![k] = c * apk - s * aqk;
          a[q]![k] = s * apk + c * aqk;
        }
        for (let k = 0; k < n; k++) {
          const vkp = v[k]![p]!, vkq = v[k]![q]!;
          v[k]![p] = c * vkp - s * vkq;
          v[k]![q] = s * vkp + c * vkq;
        }
      }
  }
  return { values: a.map((r, i) => r[i]!), vectors: v };
}

/** Convenience synchronous minimiser (used in tests and by server-side agents). */
export function cmaesMinimize(f: (x: number[]) => number, x0: number[], sigma0: number, opts: { maxGenerations?: number; seed?: number; lambda?: number; onGeneration?: (es: CMAES) => void } = {}) {
  const es = new CMAES(x0, sigma0, opts);
  for (let g = 0; g < (opts.maxGenerations ?? 60); g++) {
    const xs = es.ask();
    es.tell(xs, xs.map(f));
    opts.onGeneration?.(es);
    if (es.sigma < 1e-8) break;
  }
  return es.best;
}
