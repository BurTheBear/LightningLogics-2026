import { Schematic } from '@lab/schema';
import { checkSchematic, simulatePower } from '@lab/sim';
import ex from '../examples/blanket-launcher/schematic.json';
for (const k of ['asBuilt', 'revised'] as const) {
  const s = Schematic.parse(ex[k]);
  const r = checkSchematic(s, { latchLoad: 120 });
  console.log('==', k);
  for (const i of r.issues) console.log(i.severity, i.id, '|', i.title, '|', i.detail.slice(0, 140));
  console.log('passed', r.passed);
  const p = simulatePower(s);
  console.log(p.rails.map((x) => `${x.net} min ${x.minV.toFixed(2)}`).join('; '), '| mcu', p.mcuSupply.map((m) => `${m.minV.toFixed(2)} unsafe ${m.unsafeMs.toFixed(0)}ms reset ${m.resets}`));
}
