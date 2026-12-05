import { MATERIALS, type Mechanism, type Part, type Shape, type Vec3, type Quat, type MaterialName } from '@lab/schema';
import { meshMassProps, printedDensityFactor } from './massprops';
import { bounds, quatFromAxisAngle, shapeMesh, transformMesh, type Mesh } from './mesh';

/** Printer profile. Masses are kg, lengths m (SI) — the UI converts. */
export interface Printer {
  name: string;
  bed: Vec3;
  /** Typical PLA throughput at 0.2 mm layers, g/h. */
  gramsPerHour: number;
  /** Heat-up, levelling and purge per plate, h. */
  plateOverheadH: number;
  /** USD per gram of filament. */
  costPerGram: number;
}
export const P1S: Printer = { name: 'Bambu Lab P1S', bed: [0.256, 0.256, 0.256], gramsPerHour: 11, plateOverheadH: 0.15, costPerGram: 0.022 };

export interface PlateItem {
  key: string;
  partId: string;
  bodyId: string;
  name: string;
  material: MaterialName;
  /** [index, count] when a part had to be split to fit the bed. */
  segment?: [number, number];
  /** Footprint min corner on the bed and footprint size after placement (m). */
  x: number;
  y: number;
  w: number;
  d: number;
  h: number;
  /** Rotation about the bed normal applied on the plate (deg). */
  rotZ: 0 | 45 | 90;
  /** Which local axis of the part points up. */
  up: 'x' | 'y' | 'z';
  mass: number;
  hours: number;
  /** Mesh in bed coordinates (m, Z up, min z = 0). */
  mesh: Mesh;
  notes: string[];
}
export interface Plate {
  index: number;
  items: PlateItem[];
  mass: number;
  hours: number;
  cost: number;
  /** Footprint area / usable bed area. */
  fill: number;
}
export interface FabPlan {
  printer: Printer;
  plates: Plate[];
  mass: number;
  hours: number;
  cost: number;
  warnings: string[];
  /** Printed parts that could not be made to fit. */
  oversize: string[];
}

const MARGIN = 0.008;
const GAP = 0.006;

interface Oriented { mesh: Mesh; w: number; d: number; h: number; up: 'x' | 'y' | 'z'; notes: string[] }

function sizeOf(m: Mesh): Vec3 {
  return bounds(m).size;
}

/** Translate so the bounding box min is the origin. */
function toOrigin(m: Mesh): Mesh {
  const b = bounds(m);
  return transformMesh(m, [-b.min[0], -b.min[1], -b.min[2]]);
}

const UP_ROT: Record<'x' | 'y' | 'z', Quat> = {
  z: [0, 0, 0, 1],
  y: quatFromAxisAngle([1, 0, 0], Math.PI / 2), // local +y → bed +z
  x: quatFromAxisAngle([0, 1, 0], -Math.PI / 2), // local +x → bed +z
};

/**
 * Choose a print orientation: flat on the largest face (smallest dimension up), except short or
 * stubby cylinders which stand on their end so they print without supports.
 */
export function orientForPrint(part: Part, mesh: Mesh, bed: Vec3 = P1S.bed): Oriented {
  const s = sizeOf(mesh);
  const notes: string[] = [];
  let up: 'x' | 'y' | 'z';
  if (part.shape.kind === 'cylinder') {
    const { radius: r, length: L } = part.shape;
    const stand = L <= bed[2] && (L <= 0.12 || L / (2 * r) <= 6);
    up = stand ? 'y' : 'x';
    if (!stand) notes.push('Lying cylinder: print with a 0.6 mm flat or tree supports underneath.');
  } else {
    const order = (['x', 'y', 'z'] as const).map((a, i) => ({ a, v: s[i]! })).sort((p, q) => p.v - q.v);
    up = order[0]!.a;
  }
  let m = toOrigin(transformMesh(mesh, [0, 0, 0], UP_ROT[up]));
  let [w, d, h] = sizeOf(m);
  if (w < d) {
    m = toOrigin(transformMesh(m, [0, 0, 0], quatFromAxisAngle([0, 0, 1], Math.PI / 2)));
    [w, d, h] = sizeOf(m);
  }
  return { mesh: m, w, d, h, up, notes };
}

/** Split a box / cylinder along its longest local axis into n equal pieces (other shapes cannot be split here). */
export function splitShape(shape: Shape, n: number): Shape | null {
  if (shape.kind === 'box') {
    const s = [...shape.size] as Vec3;
    const k = s.indexOf(Math.max(...s));
    s[k] = s[k]! / n;
    return { kind: 'box', size: s };
  }
  if (shape.kind === 'cylinder') {
    if (shape.length < 2 * shape.radius) return null;
    return { kind: 'cylinder', radius: shape.radius, length: shape.length / n };
  }
  if (shape.kind === 'extrusion') return { ...shape, depth: shape.depth / n };
  return null;
}

const fitsStraight = (w: number, d: number, u: number) => w <= u && d <= u;
const fitsDiagonal = (w: number, d: number, u: number) => (w + d) / Math.SQRT2 <= u;

/** Printed mass of a part (kg) exactly as the simulator computes it. */
export function printedMass(part: Part, meshes: Mechanism['meshes']): number {
  const local = shapeMesh(part.shape, meshes);
  const mat = MATERIALS[part.material];
  let mp = meshMassProps(local, mat.density);
  if (part.printed && mp.volume > 0) mp = meshMassProps(local, mat.density * printedDensityFactor(local, mp.volume, part.infill));
  return part.massOverride ?? mp.mass;
}

/**
 * Turn every printed part into placed, bed-ready meshes: orient, split when needed, then shelf-pack
 * onto as few plates as possible. Diagonal-only parts get a plate of their own.
 */
export function planPlates(mech: Mechanism, printer: Printer = P1S): FabPlan {
  const usable = printer.bed[0] - 2 * MARGIN;
  const warnings: string[] = [];
  const oversize: string[] = [];
  const queue: Omit<PlateItem, 'x' | 'y' | 'rotZ'>[] = [];
  const diagonal: Omit<PlateItem, 'x' | 'y' | 'rotZ'>[] = [];

  for (const b of mech.bodies)
    for (const p of b.parts) {
      if (!p.printed || p.role === 'payload') continue;
      const mass = printedMass(p, mech.meshes);
      const o = orientForPrint(p, shapeMesh(p.shape, mech.meshes), printer.bed);
      const base = { partId: p.id, bodyId: b.id, name: p.name, material: p.material, up: o.up };
      const hrs = (m: number) => (m * 1000) / printer.gramsPerHour;
      if (o.h > printer.bed[2]) {
        oversize.push(p.id);
        warnings.push(`${p.name}: ${(o.h * 1000).toFixed(0)} mm tall even when laid flat — taller than the ${printer.name} build volume.`);
        continue;
      }
      if (fitsStraight(o.w, o.d, usable)) {
        queue.push({ ...base, key: p.id, w: o.w, d: o.d, h: o.h, mass, hours: hrs(mass), mesh: o.mesh, notes: o.notes });
        continue;
      }
      if (fitsDiagonal(o.w, o.d, usable)) {
        diagonal.push({ ...base, key: p.id, w: o.w, d: o.d, h: o.h, mass, hours: hrs(mass), mesh: o.mesh, notes: [...o.notes, 'Placed diagonally — it is longer than the bed is wide.'] });
        continue;
      }
      const n = Math.ceil(o.w / (usable - 0.004));
      const seg = splitShape(p.shape, n);
      if (!seg) {
        oversize.push(p.id);
        warnings.push(`${p.name} is ${(o.w * 1000).toFixed(0)} mm long and is not a box, rod or extrusion — split it in CAD before printing.`);
        continue;
      }
      const so = orientForPrint({ ...p, shape: seg }, shapeMesh(seg, mech.meshes), printer.bed);
      warnings.push(`${p.name} is ${(o.w * 1000).toFixed(0)} mm long: split into ${n} pieces. Join with a 40 mm printed splice plate, 2× M3 bolts per side and CA glue — the joint itself is not simulated.`);
      for (let k = 0; k < n; k++)
        queue.push({ ...base, key: `${p.id}#${k + 1}`, segment: [k + 1, n], w: so.w, d: so.d, h: so.h, mass: mass / n, hours: hrs(mass / n), mesh: so.mesh, notes: so.notes });
    }

  // ---- shelf packing (largest depth first) ----
  type Shelf = { y: number; h: number; x: number };
  type Open = { items: PlateItem[]; shelves: Shelf[]; used: number };
  const open: Open[] = [];
  queue.sort((a, b) => b.d - a.d || b.w - a.w);
  for (const it of queue) {
    let placed = false;
    for (const pl of open) {
      for (const sh of pl.shelves)
        if (sh.x + it.w <= usable + 1e-9 && it.d <= sh.h + 1e-9) {
          pl.items.push(place(it, MARGIN + sh.x, MARGIN + sh.y, 0));
          sh.x += it.w + GAP;
          placed = true;
          break;
        }
      if (placed) break;
      if (pl.used + it.d <= usable + 1e-9) {
        const sh: Shelf = { y: pl.used, h: it.d, x: it.w + GAP };
        pl.shelves.push(sh);
        pl.used += it.d + GAP;
        pl.items.push(place(it, MARGIN, MARGIN + sh.y, 0));
        placed = true;
        break;
      }
    }
    if (!placed) {
      const pl: Open = { items: [], shelves: [{ y: 0, h: it.d, x: it.w + GAP }], used: it.d + GAP };
      pl.items.push(place(it, MARGIN, MARGIN, 0));
      open.push(pl);
    }
  }
  const plates: Plate[] = open.map((o, i) => finish(i, o.items));
  for (const it of diagonal) {
    const m = toOrigin(transformMesh(it.mesh, [0, 0, 0], quatFromAxisAngle([0, 0, 1], Math.PI / 4)));
    const [w, d] = sizeOf(m);
    const x = (printer.bed[0] - w) / 2;
    const y = (printer.bed[1] - d) / 2;
    plates.push(finish(plates.length, [{ ...it, x, y, w, d, rotZ: 45, mesh: transformMesh(m, [x, y, 0]) }]));
  }

  function place(it: Omit<PlateItem, 'x' | 'y' | 'rotZ'>, x: number, y: number, rotZ: 0): PlateItem {
    return { ...it, x, y, rotZ, mesh: transformMesh(it.mesh, [x, y, 0]) };
  }
  function finish(index: number, items: PlateItem[]): Plate {
    const mass = items.reduce((s, i) => s + i.mass, 0);
    const area = items.reduce((s, i) => s + i.w * i.d, 0);
    return { index, items, mass, hours: items.reduce((s, i) => s + i.hours, 0) + printer.plateOverheadH, cost: mass * 1000 * printer.costPerGram, fill: area / (usable * usable) };
  }

  const mass = plates.reduce((s, p) => s + p.mass, 0);
  return { printer, plates, mass, hours: plates.reduce((s, p) => s + p.hours, 0), cost: mass * 1000 * printer.costPerGram, warnings, oversize };
}

/** Reassemble the parts of a plan back into their original part frames (for round-trip checks). */
export function plateItemsOf(plan: FabPlan): PlateItem[] {
  return plan.plates.flatMap((p) => p.items);
}

