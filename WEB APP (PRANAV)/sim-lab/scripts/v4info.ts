import { initPhysics, simulate, buildMechanism } from '@lab/sim';
import { exampleDesignsNode } from './example';
await initPhysics();
for (const d of exampleDesignsNode().filter((x) => ['v1', 'v4'].includes(x.id))) {
  const r = simulate(buildMechanism(d), { payloadModel: 'cloth', record: false });
  console.log(d.id, JSON.stringify(Object.fromEntries(['range','targetError','launchSpeed','launchAngle','maxTilt','minSafetyFactor','storedEnergy','payloadEnergy','efficiency','coverage','filamentGrams'].map(k=>[k, +(r.metrics[k]??NaN).toFixed(3)]))));
}
