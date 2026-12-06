// Generates the sample CAD parts shipped with the example project (STL, millimetres).
import { writeFileSync } from 'node:fs';
import { extrusionMesh, cylinderMesh, writeSTL, meshHealth } from '@lab/sim';

const out = new URL('../examples/blanket-launcher/cad/', import.meta.url);

// Tapered launch arm with a raised lip at the tip (metres, written as mm)
const arm = extrusionMesh(
  [[0, -0.017], [0.3, -0.009], [0.3, 0.03], [0.288, 0.03], [0.288, 0.009], [0, 0.017]],
  0.012,
);
writeFileSync(new URL('tapered-arm.stl', out), writeSTL(arm, 'tapered-arm'));

// Weighted training puck: a disc-ish payload for range tests
const puck = cylinderMesh(0.05, 0.035, 48);
writeFileSync(new URL('training-puck.stl', out), writeSTL(puck, 'training-puck'));
console.log('arm', meshHealth(arm), 'puck', meshHealth(puck));
