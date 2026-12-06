import { initPhysics, simulate, buildMechanism } from '@lab/sim';
import { DesignFile, defaultParams, CONCEPTS, formatMetric, type ConceptType } from '@lab/schema';
await initPhysics();
const model = (process.argv[2] ?? 'point') as 'point' | 'cloth';
for (const c of Object.keys(CONCEPTS) as ConceptType[]) {
  const d = DesignFile.parse({ id: c, name: c, concept: c, params: defaultParams(c) });
  const r = simulate(buildMechanism(d), { payloadModel: model, record: false });
  const m = r.metrics;
  console.log(c.padEnd(14), ['range', 'launchSpeed', 'launchAngle', 'maxTilt', 'minSafetyFactor', 'efficiency', 'energyDrift', 'coverage', 'filamentGrams', 'stalled'].map((k) => `${k}=${formatMetric(k, m[k])}`).join(' '), `${r.wallMs.toFixed(0)}ms`);
  console.log('   ', r.stresses.filter((s) => s.safetyFactor < 1.5).map((s) => `${s.name}:${s.safetyFactor.toFixed(2)}`).join(', '), '|', r.events.filter(e=>!['chassis-lift'].includes(e.kind)).map((e) => `${e.t.toFixed(2)} ${e.kind}`).join(', '));
}
