import { beforeAll, describe, expect, it } from 'vitest';
import { initPhysics, runValidationSuite, simulate, buildMechanism } from '../src';
import { DesignFile, defaultParams, CONCEPTS, type ConceptType } from '@lab/schema';

beforeAll(async () => { await initPhysics(); });

describe('analytic validation', () => {
  it('matches closed-form results', () => {
    const results = runValidationSuite();
    for (const r of results) console.log(`${r.pass ? 'PASS' : 'FAIL'} ${r.name}: expected ${r.expected.toFixed(4)} measured ${r.measured.toFixed(4)} (${(r.error * 100).toFixed(2)}%) ${r.wallMs.toFixed(0)}ms`);
    for (const r of results) expect(r.pass, r.name).toBe(true);
  }, 60000);
});

describe('concept mechanisms', () => {
  for (const c of Object.keys(CONCEPTS) as ConceptType[]) {
    it(`${c} fires and lands`, () => {
      const d = DesignFile.parse({ id: c, name: c, concept: c, params: defaultParams(c) });
      const r = simulate(buildMechanism(d), { payloadModel: 'point', record: false });
      const m = r.metrics;
      console.log(c, `range=${m.range?.toFixed(2)} v=${m.launchSpeed?.toFixed(2)} ang=${((m.launchAngle! * 180) / Math.PI).toFixed(0)} tilt=${((m.maxTilt! * 180) / Math.PI).toFixed(1)} SF=${m.minSafetyFactor?.toFixed(2)} drift=${(m.energyDrift! * 100).toFixed(2)}% stalled=${m.stalled} ${r.wallMs.toFixed(0)}ms`, r.events.map((e) => `${e.t.toFixed(3)} ${e.kind}`).join(', '));
      expect(m.stalled).toBe(0);
      expect(m.range).toBeGreaterThan(0.3);
    }, 30000);
  }
  it('is deterministic', () => {
    const d = DesignFile.parse({ id: 'a', name: 'a', concept: 'band-arm', params: defaultParams('band-arm') });
    const a = simulate(buildMechanism(d), { payloadModel: 'point', record: false });
    const b = simulate(buildMechanism(d), { payloadModel: 'point', record: false });
    expect(a.metrics.range).toBe(b.metrics.range);
  }, 30_000); // two full sims; slow when every package's suite runs in parallel
  it('cloth payload unfolds in flight', () => {
    const d = DesignFile.parse({ id: 'a', name: 'a', concept: 'band-arm', params: defaultParams('band-arm') });
    const r = simulate(buildMechanism(d), { payloadModel: 'cloth', record: true });
    console.log('cloth', r.metrics.range, r.metrics.coverage, r.wallMs, r.trace?.cloth?.frames);
    expect(r.metrics.coverage).toBeGreaterThan(0.05);
  }, 30000);
});
