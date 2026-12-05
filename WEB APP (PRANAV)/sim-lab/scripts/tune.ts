import { initPhysics, simulate, buildMechanism, scoreDesign } from '@lab/sim';
import { DesignFile, defaultParams, formatMetric, type ConceptType } from '@lab/schema';
await initPhysics();
const cands: [ConceptType, Record<string, number>][] = JSON.parse(process.argv[2]!);
for (const [c, p] of cands) {
  const d = DesignFile.parse({ id: c, name: c, concept: c, params: { ...defaultParams(c), ...p } });
  const r = simulate(buildMechanism(d), { payloadModel: 'point', record: false });
  const m = r.metrics;
  console.log(c, JSON.stringify(p), '\n   ', ['range', 'targetError', 'launchSpeed', 'launchAngle', 'maxTilt', 'hopTime', 'minSafetyFactor', 'filamentGrams', 'success'].map((k) => `${k}=${formatMetric(k, m[k])}`).join(' '), 'score=', scoreDesign(m).score.toFixed(2), r.stresses.filter(s=>s.safetyFactor<1.3).map(s=>s.name+':'+s.safetyFactor.toFixed(2)).join(','));
}
