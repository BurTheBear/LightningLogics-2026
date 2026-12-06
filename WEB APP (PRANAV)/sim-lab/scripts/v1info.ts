import { initPhysics, simulate, buildMechanism, applyMultipliers } from '@lab/sim';
import { exampleDesignsNode } from './example';
await initPhysics();
const ds = exampleDesignsNode();
const v1 = ds[0]!;
const mech = buildMechanism(v1);
console.log(mech.bodies.map((b) => `${b.id}: ${b.parts.map((p) => `${p.id}(${p.name}|${p.role})`).join(', ')}`).join('\n'));
const r = simulate(mech, { payloadModel: 'point', record: true, recordHz: 240 });
console.log('POINT nominal', JSON.stringify(Object.fromEntries(['range','targetError','launchSpeed','launchAngle','maxTilt','minSafetyFactor','storedEnergy','payloadEnergy','efficiency','releaseTime','peakPinForce'].map(k=>[k, +(r.metrics[k]??NaN).toFixed(3)]))));
console.log(r.events.map((e) => `${e.t.toFixed(3)} ${e.kind} ${e.label} ${e.partId ?? ''} ${e.value ?? ''}`).join('\n'));
console.log(r.stresses.slice(0,6).map(s=>`${s.partId} ${s.name} SF ${s.safetyFactor.toFixed(2)} ${s.mode}`).join('\n'));
const truth = applyMultipliers(v1, ['bandK', 'latchFriction', 'pivotDamping'], [Math.log(0.78), Math.log(1.68), Math.log(3)]);
const rt = simulate(buildMechanism(truth), { payloadModel: 'point', record: true, recordHz: 240 });
console.log('TRUTH', JSON.stringify(Object.fromEntries(['range','launchSpeed','launchAngle','maxTilt','storedEnergy','payloadEnergy','efficiency'].map(k=>[k, +(rt.metrics[k]??NaN).toFixed(3)]))));
console.log(rt.events.map((e) => `${e.t.toFixed(3)} ${e.kind}`).join(' | '));
for (const d of ds) { const c = simulate(buildMechanism(d), { payloadModel: 'cloth', record: false }); console.log(d.id, 'cloth range', c.metrics.range?.toFixed(3), 'SF', c.metrics.minSafetyFactor?.toFixed(2), 'tilt', c.metrics.maxTilt?.toFixed(3), 'cov', c.metrics.coverage?.toFixed(2), 'g', ((c.metrics.filamentGrams??0)*1000).toFixed(0)); }
