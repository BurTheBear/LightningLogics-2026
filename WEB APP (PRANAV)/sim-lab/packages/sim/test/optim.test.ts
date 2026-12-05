import { beforeAll, describe, expect, it } from 'vitest';
import { cmaesMinimize, initPhysics, monteCarlo, perturb, evaluateAgainst, applyMultipliers, buildMechanism, simulate } from '../src';
import { DesignFile, defaultParams } from '@lab/schema';

beforeAll(async () => { await initPhysics(); });

describe('CMA-ES', () => {
  it('minimises the Rosenbrock function', () => {
    const f = (x: number[]) => 100 * (x[1]! - x[0]! ** 2) ** 2 + (1 - x[0]!) ** 2;
    const best = cmaesMinimize(f, [-1.2, 1], 0.5, { maxGenerations: 400, seed: 3 });
    expect(best.f).toBeLessThan(1e-6);
  });
});

describe('Monte Carlo', () => {
  it('is reproducible and produces a landing ellipse', () => {
    const d = DesignFile.parse({ id: 'a', name: 'a', concept: 'spring-hook', params: defaultParams('spring-hook') });
    expect(perturb(d, 7, 3).design.params).toEqual(perturb(d, 7, 3).design.params);
    const s = monteCarlo(d, 12, 7);
    expect(s.n).toBe(12);
    expect(s.ellipse.a).toBeGreaterThan(0);
    expect(s.pSuccess).toBeGreaterThanOrEqual(0);
  }, 60000);
});

describe('calibration', () => {
  it('recovers weakened bands from a synthetic test', () => {
    const nominal = DesignFile.parse({ id: 'a', name: 'a', concept: 'band-arm', params: defaultParams('band-arm') });
    const truth = applyMultipliers(nominal, ['bandK'], [Math.log(0.78)]);
    const r = simulate(buildMechanism(truth), { payloadModel: 'point', recordHz: 240 });
    const tr = r.trace!;
    const rel = r.events.find((e) => e.kind === 'latch-release')!.t;
    const measured = { t: Array.from(tr.channels.t!), armAngle: Array.from(tr.channels.armAngle!), payload: Array.from(tr.channels.t!).map((t, i) => ({ t, x: tr.channels.payX![i]!, y: tr.channels.payY![i]! })).filter((_, i) => i % 8 === 0), releaseT: rel, fps: 240 };
    const before = evaluateAgainst(nominal, measured).errorPct;
    const best = cmaesMinimize((x) => evaluateAgainst(applyMultipliers(nominal, ['bandK'], x), measured).cost, [0], 0.2, { maxGenerations: 12, seed: 1, lambda: 6 });
    const after = evaluateAgainst(applyMultipliers(nominal, ['bandK'], best.x), measured).errorPct;
    expect(after).toBeLessThan(before);
    expect(Math.exp(best.x[0]!)).toBeGreaterThan(0.72);
    expect(Math.exp(best.x[0]!)).toBeLessThan(0.84);
  }, 120000);
});
