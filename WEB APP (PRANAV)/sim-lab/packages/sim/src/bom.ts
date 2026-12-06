import type { Mechanism, Schematic } from '@lab/schema';
import { P1S, printedMass, type Printer } from './fabrication';

export type BomCategory = 'printed' | 'mechanical' | 'energy' | 'electronics' | 'fastener' | 'payload';
export interface BomLine {
  key: string;
  category: BomCategory;
  item: string;
  spec: string;
  qty: number;
  /** USD each. */
  unitCost: number;
  /** Where the line and its price come from. */
  basis: string;
  refs: string[];
}
export interface Bom {
  lines: BomLine[];
  total: number;
  notes: string[];
}

/** Typical single-unit hobby retail prices (USD). Rough estimates, not quotes. */
const PRICE: Record<string, number> = {
  battery: 12, mcu: 6, 'motor-driver': 5, 'dc-motor': 7, servo: 4, imu: 3, switch: 1, resistor: 0.05, led: 0.1, fuse: 0.5, regulator: 3, capacitor: 0.3,
  connector: 0.5, sensor: 3, diode: 0.1, mosfet: 0.6, other: 1,
};
const COTS_PRICE: [RegExp, number][] = [
  [/latch pin|\bpin\b/i, 1], [/plywood/i, 3], [/lipo/i, 12], [/arduino/i, 6], [/servo/i, 4], [/ballast/i, 2], [/reservoir|valve/i, 9], [/bearing/i, 1.2],
];
const priceFor = (s: string) => COTS_PRICE.find(([r]) => r.test(s))?.[1] ?? 2;

/**
 * Bill of materials from the mechanism (printed + bought parts, energy storage, joints) and the
 * wiring schematic (electronics). The schematic is authoritative for electronics, so electronic
 * parts in the mechanism are only listed when no schematic is given.
 */
export function buildBom(mech: Mechanism, schematic: Schematic | null, printer: Printer = P1S): Bom {
  const lines: BomLine[] = [];
  const notes: string[] = [];
  const add = (l: BomLine) => {
    const prev = lines.find((x) => x.category === l.category && x.item === l.item && x.spec === l.spec);
    if (prev) {
      prev.qty += l.qty;
      prev.refs.push(...l.refs);
    } else lines.push(l);
  };

  let printedCount = 0;
  for (const b of mech.bodies)
    for (const p of b.parts) {
      if (p.role === 'payload') {
        add({ key: `payload-${p.id}`, category: 'payload', item: p.name, spec: mech.payload ? `${(mech.payload.mass * 1000).toFixed(0)} g, ${(mech.payload.size * 1000).toFixed(0)} mm square` : '', qty: 1, unitCost: mech.payload?.kind === 'blanket' ? 15 : 0, basis: 'design', refs: [p.id] });
        continue;
      }
      if (p.printed) {
        const m = printedMass(p, mech.meshes);
        printedCount++;
        add({ key: `print-${p.id}`, category: 'printed', item: p.name, spec: `${p.material}, ${(p.infill * 100).toFixed(0)}% infill, ${(m * 1000).toFixed(1)} g`, qty: 1, unitCost: m * 1000 * printer.costPerGram, basis: 'simulated mass × filament price', refs: [p.id] });
        continue;
      }
      if (p.role === 'electronics' && schematic) continue;
      const spec = p.cots ?? `${p.material}`;
      add({ key: `mech-${p.cots ?? p.name}`, category: p.role === 'electronics' ? 'electronics' : 'mechanical', item: p.cots ? p.name.replace(/\s*\(.*\)$/, '') : p.name, spec, qty: 1, unitCost: priceFor(`${p.cots ?? ''} ${p.name}`), basis: 'typical retail (estimate)', refs: [p.id] });
    }

  for (const e of mech.elements) {
    if (e.kind === 'spring') {
      const band = e.tensionOnly;
      add({ key: `energy-${e.id}`, category: 'energy', item: band ? 'Latex band' : 'Extension spring', spec: `k ≈ ${e.k.toFixed(0)} N/m per strand, rest ${(e.rest * 1000).toFixed(0)} mm`, qty: e.count, unitCost: band ? 0.4 : 1.5, basis: 'design (k from simulation) · typical retail', refs: [e.id] });
    } else if (e.kind === 'torsion') {
      add({ key: `energy-${e.id}`, category: 'energy', item: 'Torsion spring', spec: `k ≈ ${e.k.toFixed(2)} N·m/rad`, qty: 1, unitCost: 2, basis: 'design · typical retail', refs: [e.id] });
    } else if (e.kind === 'cord') {
      add({ key: `energy-${e.id}`, category: 'mechanical', item: 'Kevlar cord + nichrome cutter', spec: `${(e.length * 1000).toFixed(0)} mm`, qty: 1, unitCost: 3, basis: 'typical retail (estimate)', refs: [e.id] });
    } else if (e.kind === 'piston') {
      add({ key: `energy-${e.id}`, category: 'mechanical', item: 'Pneumatic cylinder + solenoid valve', spec: e.label, qty: 1, unitCost: 14, basis: 'typical retail (estimate)', refs: [e.id] });
    }
  }

  for (const j of mech.joints)
    if (j.kind === 'revolute') add({ key: `joint-${j.id}`, category: 'fastener', item: 'M5 shoulder bolt + 2× 625ZZ bearing', spec: 'pivot', qty: 1, unitCost: 2.6, basis: 'one per revolute joint (estimate)', refs: [j.id] });
  if (printedCount) add({ key: 'm3', category: 'fastener', item: 'M3 × 10 socket screw + nut', spec: 'part mounting', qty: printedCount * 4, unitCost: 0.08, basis: 'estimate: 4 per printed part', refs: [] });

  if (schematic) {
    for (const c of schematic.components)
      add({ key: `elec-${c.ref}`, category: 'electronics', item: c.part, spec: c.ref, qty: 1, unitCost: PRICE[c.type] ?? 1, basis: 'schematic · typical retail (estimate)', refs: [c.ref] });
    add({ key: 'wire', category: 'electronics', item: 'Silicone hookup wire + JST/Dupont connectors', spec: `${schematic.nets.length} nets`, qty: 1, unitCost: 3, basis: 'estimate', refs: [] });
  } else notes.push('No schematic loaded — electronics are only what the mechanism model contains.');

  const order: BomCategory[] = ['printed', 'mechanical', 'energy', 'fastener', 'electronics', 'payload'];
  lines.sort((a, b) => order.indexOf(a.category) - order.indexOf(b.category));
  notes.push('Prices are typical single-unit hobby retail estimates, not quotes.');
  return { lines, total: lines.reduce((s, l) => s + l.qty * l.unitCost, 0), notes };
}
