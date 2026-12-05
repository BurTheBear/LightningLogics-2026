import type { WorkerRequest } from '../workers/sim.worker';
import type { SimResult, McRun, ValidationResult, CalibrationEval, MeasuredTest, SimOptions } from '@lab/sim';
import { summarizeMonteCarlo } from '@lab/sim';
import type { DesignFile, Mechanism, MonteCarloSummary } from '@lab/schema';

type Pending = { resolve: (v: unknown) => void; reject: (e: Error) => void };

class Pool {
  private workers: Worker[] = [];
  private idle: Worker[] = [];
  private queue: { req: WorkerRequest; p: Pending }[] = [];
  private pending = new Map<number, { p: Pending; w: Worker }>();
  private nextId = 1;
  readonly size: number;
  busy = 0;
  listeners = new Set<(busy: number) => void>();

  constructor() {
    const hw = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 4 : 4;
    // Strict CPU cap: never spawn more than 2 physics workers (and <= 35% of logical cores)
    this.size = Math.max(1, Math.min(2, Math.floor(hw * 0.35)));
  }
  private spawn() {
    const w = new Worker(new URL('../workers/sim.worker.ts', import.meta.url), { type: 'module' });
    w.onmessage = (ev: MessageEvent<{ id: number; ok: boolean; result?: unknown; error?: string }>) => {
      const entry = this.pending.get(ev.data.id);
      if (!entry) return;
      this.pending.delete(ev.data.id);
      if (ev.data.ok) entry.p.resolve(ev.data.result);
      else entry.p.reject(new Error(ev.data.error));
      this.release(w);
    };
    this.workers.push(w);
    return w;
  }
  private release(w: Worker) {
    this.busy--;
    this.emit();
    const job = this.queue.shift();
    if (job) this.dispatch(w, job.req, job.p);
    else this.idle.push(w);
  }
  private dispatch(w: Worker, req: WorkerRequest, p: Pending) {
    const id = this.nextId++;
    this.pending.set(id, { p, w });
    this.busy++;
    this.emit();
    w.postMessage({ id, req });
  }
  private emit() {
    for (const l of this.listeners) l(this.busy);
  }
  run<T>(req: WorkerRequest): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const p = { resolve: resolve as (v: unknown) => void, reject };
      let w = this.idle.pop();
      if (!w && this.workers.length < this.size) w = this.spawn();
      if (w) this.dispatch(w, req, p);
      else this.queue.push({ req, p });
    });
  }
}

export const pool = new Pool();

export function simulateDesign(design: DesignFile, opts: SimOptions = {}, meshes: Mechanism['meshes'] = {}, envOverride?: Partial<Mechanism['env']>) {
  return pool.run<SimResult>({ type: 'simulate', design, opts, meshes, envOverride });
}

/** Fan Monte Carlo samples across capped workers in small paced waves so total CPU stays <= 70%. */
export async function monteCarloDesign(design: DesignFile, n = 500, seed = 1, meshes: Mechanism['meshes'] = {}, onProgress?: (done: number, runs: McRun[]) => void): Promise<MonteCarloSummary> {
  const batch = 10;
  const maxInFlight = Math.max(1, Math.min(2, pool.size));
  const chunks: number[][] = [];
  for (let s = 0; s < n; s += batch) {
    chunks.push(Array.from({ length: Math.min(batch, n - s) }, (_, k) => s + k));
  }
  const runs: McRun[] = [];
  for (let i = 0; i < chunks.length; i += maxInFlight) {
    const wave = chunks.slice(i, i + maxInFlight);
    await Promise.all(
      wave.map((indices) =>
        pool.run<McRun[]>({ type: 'mc', design, meshes, seed, indices }).then((r) => {
          runs.push(...r);
          onProgress?.(runs.length, runs);
        }),
      ),
    );
    if (i + maxInFlight < chunks.length) {
      const yieldMs = typeof document !== 'undefined' && document.hidden ? 32 : 8;
      await new Promise((r) => setTimeout(r, yieldMs));
    }
  }
  runs.sort((a, b) => a.i - b.i);
  return summarizeMonteCarlo(runs, seed);
}

export function validateInWorker() {
  return pool.run<ValidationResult[]>({ type: 'validate' });
}

export function calibEval(design: DesignFile, keys: string[], xs: number[][], measured: MeasuredTest) {
  return pool.run<{ cost: number; errorPct: number }[]>({ type: 'calib', design, keys, xs, measured });
}
export function calibDetail(design: DesignFile, keys: string[], x: number[], measured: MeasuredTest) {
  return pool.run<CalibrationEval[]>({ type: 'calib', design, keys, xs: [x], measured, detail: true }).then((r) => r[0]!);
}
