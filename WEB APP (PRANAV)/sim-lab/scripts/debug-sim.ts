import { initPhysics, simulate, buildMechanism } from '@lab/sim';
import { DesignFile, defaultParams, type ConceptType } from '@lab/schema';
await initPhysics();
const c = (process.argv[2] ?? 'band-arm') as ConceptType;
const d = DesignFile.parse({ id: c, name: c, concept: c, params: defaultParams(c) });
const r = simulate(buildMechanism(d), { payloadModel: 'point', record: true, recordHz: 100 });
const ch = r.trace!.channels;
for (let i = 0; i < r.trace!.frames; i += Number(process.argv[3] ?? 2)) {
  console.log(['t', 'armAngle', 'armOmega', 'tilt', 'payX', 'payY', 'payV', 'ke', 'pe', 'elastic', 'residual', 'latchLoad'].map((k) => `${k}=${(k.includes('ngle') || k === 'tilt' ? (ch[k]![i]! * 180) / Math.PI : ch[k]![i]!).toFixed(3)}`).join(' '));
}
console.log(r.events.map((e) => `${e.t.toFixed(3)} ${e.kind} ${e.label}`).join('\n'));
console.log(r.metrics, r.stresses.map((s) => `${s.name} SF=${s.safetyFactor.toFixed(2)} σ=${(s.stress / 1e6).toFixed(1)}MPa`));
