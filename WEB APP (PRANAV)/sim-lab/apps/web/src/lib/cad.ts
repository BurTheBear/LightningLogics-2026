import armUrl from '@examples/blanket-launcher/cad/tapered-arm.stl?url';
import puckUrl from '@examples/blanket-launcher/cad/training-puck.stl?url';
import { MATERIALS, type MaterialName, type MeshData } from '@lab/schema';
import { aeroProfile, bounds, meshHealth, meshMassProps, parseCAD, principalMoments, printedDensityFactor, weld, type AeroProfile, type MassProps, type Mesh } from '@lab/sim';

export const UNITS = { mm: 0.001, cm: 0.01, m: 1, in: 0.0254 } as const;
export type Unit = keyof typeof UNITS;

export interface CadAsset {
  id: string;
  name: string;
  fileName: string;
  /** mesh in file units */
  mesh: Mesh;
  unit: Unit;
  material: MaterialName;
  infill: number;
  health: ReturnType<typeof meshHealth>;
  bytes: number;
  addedAt: number;
}

export interface CadAnalysis {
  sizeMm: [number, number, number];
  volumeCm3: number;
  mass: number;
  massProps: MassProps;
  principal: [number, number, number];
  aero: AeroProfile;
  printable: boolean;
  warnings: string[];
}

/** Guess the file's length unit from its overall size (most CAD exports are mm). */
export function guessUnit(m: Mesh): Unit {
  const s = Math.max(...bounds(m).size);
  if (s > 2) return 'mm';
  if (s > 0.5) return 'cm';
  return 'm';
}

export async function loadCadFile(file: File | { name: string; arrayBuffer: () => Promise<ArrayBuffer>; size: number }): Promise<CadAsset> {
  const buf = await file.arrayBuffer();
  const raw = await parseCAD(file.name, buf);
  if (raw.indices.length === 0) throw new Error('The file contains no triangles.');
  const mesh = weld(raw, 1e-5 * Math.max(1e-6, ...bounds(raw).size));
  return {
    id: `cad-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    name: file.name.replace(/\.[^.]+$/, ''),
    fileName: file.name,
    mesh,
    unit: guessUnit(mesh),
    material: 'PLA',
    infill: 0.3,
    health: meshHealth(mesh),
    bytes: file.size,
    addedAt: Date.now(),
  };
}

export function scaled(m: Mesh, s: number): Mesh {
  const p = new Float32Array(m.positions.length);
  for (let i = 0; i < p.length; i++) p[i] = m.positions[i]! * s;
  return { positions: p, indices: m.indices };
}

export function analyseCad(a: CadAsset): CadAnalysis {
  const m = scaled(a.mesh, UNITS[a.unit]);
  const mat = MATERIALS[a.material];
  const raw = meshMassProps(m, mat.density);
  const vol = Math.abs(raw.volume);
  const factor = mat.printable ? printedDensityFactor(m, vol, a.infill) : 1;
  const mp = meshMassProps(m, mat.density * factor);
  const b = bounds(m);
  const warnings: string[] = [];
  if (!a.health.watertight) warnings.push(`Mesh is not watertight (${a.health.boundaryEdges} open edges): volume, mass and inertia are approximate.`);
  if (a.health.nonManifoldEdges) warnings.push(`${a.health.nonManifoldEdges} non-manifold edges.`);
  if (raw.volume < 0) warnings.push('Triangles are wound inside-out; volume sign was corrected.');
  const bed = 0.256;
  const sorted = [...b.size].sort((x, y) => x - y);
  const printable = sorted[1]! <= bed && sorted[2]! <= bed * Math.SQRT2;
  if (!printable) warnings.push('Larger than a 256 mm bed, even diagonally: split the part.');
  return {
    sizeMm: b.size.map((v) => v * 1000) as [number, number, number],
    volumeCm3: vol * 1e6,
    mass: Math.abs(mp.mass),
    massProps: mp,
    principal: principalMoments(mp.inertia).map(Math.abs) as [number, number, number],
    aero: aeroProfile(m, 80),
    printable,
    warnings,
  };
}

/**
 * Re-orient a part into the twin's arm frame: longest axis → +x starting at the pivot,
 * middle axis → y (swing plane), shortest → z (thickness). Returned in file units.
 */
export function toArmFrame(m: Mesh): MeshData {
  const b = bounds(m);
  const order = [0, 1, 2].sort((i, j) => b.size[j]! - b.size[i]!);
  const pos: number[] = [];
  for (let i = 0; i < m.positions.length; i += 3) {
    const v = [m.positions[i]!, m.positions[i + 1]!, m.positions[i + 2]!];
    const c = (k: number) => v[k]! - (k === order[0] ? b.min[k]! : (b.min[k]! + b.max[k]!) / 2);
    pos.push(c(order[0]!), c(order[1]!), c(order[2]!));
  }
  // keep handedness: if the axis permutation is odd, mirror z and flip winding
  const odd = (order[0]! > order[1]! ? 1 : 0) + (order[0]! > order[2]! ? 1 : 0) + (order[1]! > order[2]! ? 1 : 0);
  const idx = Array.from(m.indices);
  if (odd % 2 === 1) for (let i = 0; i < idx.length; i += 3) [idx[i + 1], idx[i + 2]] = [idx[i + 2]!, idx[i + 1]!];
  return { positions: pos, indices: idx };
}

/** Centre a part on its bounding-box centre (payloads, add-ons). */
export function centred(m: Mesh): MeshData {
  const b = bounds(m);
  const c = [0, 1, 2].map((k) => (b.min[k]! + b.max[k]!) / 2);
  const pos: number[] = [];
  for (let i = 0; i < m.positions.length; i += 3) pos.push(m.positions[i]! - c[0]!, m.positions[i + 1]! - c[1]!, m.positions[i + 2]! - c[2]!);
  return { positions: pos, indices: Array.from(m.indices) };
}

export function armLengthOf(m: Mesh, unit: Unit) {
  return Math.max(...bounds(m).size) * UNITS[unit];
}

export const SAMPLE_CAD = [
  { file: 'tapered-arm.stl', url: armUrl, label: 'Tapered arm with lip', role: 'arm' as const },
  { file: 'training-puck.stl', url: puckUrl, label: 'Training puck (payload)', role: 'payload' as const },
];

export async function loadSample(file: string): Promise<CadAsset> {
  const url = SAMPLE_CAD.find((s) => s.file === file)?.url ?? '';
  const r = await fetch(url);
  if (!r.ok) throw new Error(`Could not load sample ${file} (${r.status})`);
  const buf = await r.arrayBuffer();
  return loadCadFile({ name: file, size: buf.byteLength, arrayBuffer: async () => buf });
}
