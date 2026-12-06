/// <reference lib="webworker" />
import { initPhysics, simulate, buildMechanism, perturb, runSample, runValidationSuite, evaluateAgainst, applyMultipliers, type SimOptions, type MeasuredTest } from '@lab/sim';
import type { DesignFile, Mechanism } from '@lab/schema';

export type WorkerRequest =
  | { type: 'simulate'; design: DesignFile; meshes?: Mechanism['meshes']; opts?: SimOptions; envOverride?: Partial<Mechanism['env']> }
  | { type: 'mc'; design: DesignFile; meshes?: Mechanism['meshes']; seed: number; indices: number[] }
  | { type: 'validate' }
  | { type: 'calib'; design: DesignFile; keys: string[]; xs: number[][]; measured: MeasuredTest; detail?: boolean };

const ready = initPhysics();

self.onmessage = async (ev: MessageEvent<{ id: number; req: WorkerRequest }>) => {
  const { id, req } = ev.data;
  try {
    await ready;
    let result: unknown;
    const transfer: Transferable[] = [];
    if (req.type === 'simulate') {
      const mech = buildMechanism(req.design, req.meshes ?? {});
      if (req.envOverride) mech.env = { ...mech.env, ...req.envOverride };
      const r = simulate(mech, req.opts);
      if (r.trace) {
        transfer.push(r.trace.poses.buffer, r.trace.elements.buffer, ...Object.values(r.trace.channels).map((c) => c.buffer));
        if (r.trace.cloth) transfer.push(r.trace.cloth.positions.buffer);
      }
      result = r;
    } else if (req.type === 'mc') {
      result = req.indices.map((i) => {
        const run = runSample(perturb(req.design, req.seed, i), req.meshes ?? {});
        return { ...run, metrics: run.metrics };
      });
    } else if (req.type === 'validate') {
      result = runValidationSuite();
    } else if (req.type === 'calib') {
      result = req.xs.map((x) => {
        const e = evaluateAgainst(applyMultipliers(req.design, req.keys, x), req.measured);
        return req.detail ? e : { cost: e.cost, errorPct: e.errorPct };
      });
    }
    (self as unknown as Worker).postMessage({ id, ok: true, result }, transfer);
  } catch (e) {
    (self as unknown as Worker).postMessage({ id, ok: false, error: e instanceof Error ? e.message : String(e) });
  }
};
