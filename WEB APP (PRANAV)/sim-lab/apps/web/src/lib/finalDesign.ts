import { parseSTL, meshMassProps, combineMassProps, printedDensityFactor, bounds, boxMesh, mergeMeshes, transformMesh, projectedArea, type Mesh, type MassProps } from '@lab/sim';

/** The final printed design: a red & black body kit for the Freenove FNK0041 car, all on one 256 mm plate. */
export const FINAL = {
  name: 'Pyro Bot',
  edition: 'Red & Black · one-plate X2D edition',
  car: 'Freenove FNK0041 4WD car kit (not printed)',
  printer: 'Bambu Lab X2D (AMS Pro, two nozzles)',
  plate: { w: 253.2, d: 254.0, bed: 256, supports: false },
  settings: '0.20 mm layers · 3 walls · 25–30% gyroid · supports off',
  colors: { black: 'Matte Black PLA', red: 'Fire-Engine Red PLA' },
  fit: { boardWidth: 145.6, clipSpan: 146.1, clearancePerSide: 0.25, boltsXY: [[42.5, 99.1], [-42.5, 99.1], [42.5, -104.9], [-42.5, -104.9]] as [number, number][] },
  parts: [
    { file: 'Top_Monocoque_Deck', name: 'Top monocoque deck', color: 'black', role: 'Carries the electronics bay and mounts to the car with 4× M3' },
    { file: 'Front_Webcam_Mast_Spine', name: 'Webcam mast spine', color: 'black', role: 'Triangulated mast that lifts the camera' },
    { file: 'Front_Webcam_Perch_Bar', name: 'Webcam perch bar', color: 'red', role: 'Camera rail at the top of the mast' },
    { file: 'Blanket_Fork_Prong_L', name: 'Blanket fork prong L', color: 'red', role: 'Carries the folded blanket forward of the car' },
    { file: 'Blanket_Fork_Prong_R', name: 'Blanket fork prong R', color: 'red', role: 'Carries the folded blanket forward of the car' },
    { file: 'Front_Arch_Leg_Frame', name: 'Front arch leg frame', color: 'red', role: 'Front support arch, clips over the car body' },
    { file: 'Rear_Arch_Leg_Frame', name: 'Rear arch leg frame', color: 'red', role: 'Rear support arch' },
    { file: 'Mid_Snap_Leg_L', name: 'Mid snap leg L', color: 'red', role: 'Snap-fit side leg' },
    { file: 'Mid_Snap_Leg_R', name: 'Mid snap leg R', color: 'red', role: 'Snap-fit side leg' },
  ] as const,
  renders: [
    { file: '01_hero_front_right_x2d.png', label: 'Front right' },
    { file: '02_hero_rear_left_x2d.png', label: 'Rear left' },
    { file: '03_side_profile_x2d.png', label: 'Side profile' },
    { file: '04_top_holes_and_forks_x2d.png', label: 'Top' },
    { file: '05_X2D_Single_Plate_256x256_Preview.png', label: 'Print plate' },
  ],
  plates: ['X2D_SINGLE_PLATE_NOZZLE1_BLACK.stl', 'X2D_SINGLE_PLATE_NOZZLE2_RED.stl', 'X2D_SINGLE_PLATE_ALL_COMBINED.stl'],
};
export const PART_COLOR = { black: '#1b1d21', red: '#b3242b' } as const;

/**
 * Resolve a static asset path relative to `document.baseURI` so it works identically at root (`/`),
 * inside a subfolder (`/simulator/` or `/simulator/index.html`), and inside an iOS `WKWebView`
 * custom scheme (`pyrosim://app/index.html`).
 */
export function assetUrl(relPath: string): string {
  const clean = relPath.replace(/^\/+/, '');
  const base = (import.meta.env.BASE_URL || '/').replace(/\/?$/, '/');
  try {
    if (typeof window !== 'undefined' && window.location?.origin && window.location.origin !== 'null') {
      return new URL(`${base}${clean}`, window.location.origin).toString();
    }
    if (typeof document !== 'undefined' && document.baseURI) {
      return new URL(`${base}${clean}`, document.baseURI).toString();
    }
  } catch {
    // fall through
  }
  return `${base}${clean}`;
}

export interface FinalPart {
  file: string;
  name: string;
  color: 'black' | 'red';
  role: string;
  /** In app coordinates: metres, Y up, +X forward. */
  mesh: Mesh;
  mass: number;
  props: MassProps;
  size: [number, number, number];
}

let cache: Promise<FinalPart[]> | null = null;

/** Load the part STLs. CAD is mm with Z up and +Y forward; the app is metres with Y up and +X forward. */
export function loadFinalParts(): Promise<FinalPart[]> {
  cache ??= Promise.all(
    FINAL.parts.map(async (p) => {
      const r = await fetch(assetUrl(`final/parts/${p.file}.stl`));
      if (!r.ok) throw new Error(`${p.file}.stl: HTTP ${r.status}`);
      const raw = parseSTL(await r.arrayBuffer());
      const P = raw.positions;
      const out = new Float32Array(P.length);
      for (let i = 0; i < P.length; i += 3) {
        out[i] = P[i + 1]! / 1000; // forward
        out[i + 1] = (P[i + 2]! - 64.5) / 1000; // up, lowest leg on the floor
        out[i + 2] = P[i]! / 1000; // side
      }
      const mesh: Mesh = { positions: out, indices: raw.indices };
      const solid = meshMassProps(mesh, 1240);
      const props = meshMassProps(mesh, solid.volume > 0 ? 1240 * printedDensityFactor(mesh, solid.volume, 0.3) : 0);
      const b = bounds(mesh).size;
      return { ...p, mesh, mass: props.mass, props, size: [b[0], b[1], b[2]] as [number, number, number] };
    }),
  );
  return cache;
}

/** Facts handed to the AI (all from the CAD and its audit, no guesses). */
export function finalFacts(parts: FinalPart[] | null) {
  return {
    name: FINAL.name,
    edition: FINAL.edition,
    basedOn: FINAL.car,
    printer: FINAL.printer,
    plate: `${FINAL.plate.w} × ${FINAL.plate.d} mm on a ${FINAL.plate.bed} mm bed, no supports, one print run`,
    settings: FINAL.settings,
    fit: `clips over the ${FINAL.fit.boardWidth} mm board with ${FINAL.fit.clearancePerSide} mm clearance per side; 4× M3 standoffs`,
    parts: (parts ?? []).map((p) => ({ name: p.name, color: p.color, role: p.role, grams: +(p.mass * 1000).toFixed(1), sizeMm: p.size.map((v) => Math.round(v * 1000)) })),
    totalGrams: parts ? +(parts.reduce((s, p) => s + p.mass, 0) * 1000).toFixed(0) : null,
  };
}

export interface Finding { ok: boolean; title: string; detail: string }
export interface KitAnalysis {
  mass: number;
  com: [number, number, number];
  size: [number, number, number];
  footprint: [number, number][];
  /** Smallest horizontal distance from the CoG to the footprint edge, m. */
  margin: number;
  tipAngleDeg: number;
  inertia: [number, number, number];
  heaviest: { name: string; share: number };
  findings: Finding[];
}

/** 2D convex hull (monotone chain). */
function hull(pts: [number, number][]): [number, number][] {
  const p = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o: number[], a: number[], b: number[]) => (a[0]! - o[0]!) * (b[1]! - o[1]!) - (a[1]! - o[1]!) * (b[0]! - o[0]!);
  const lo: [number, number][] = [], up: [number, number][] = [];
  for (const q of p) { while (lo.length >= 2 && cross(lo[lo.length - 2]!, lo[lo.length - 1]!, q) <= 0) lo.pop(); lo.push(q); }
  for (const q of p.reverse()) { while (up.length >= 2 && cross(up[up.length - 2]!, up[up.length - 1]!, q) <= 0) up.pop(); up.push(q); }
  return [...lo.slice(0, -1), ...up.slice(0, -1)];
}

/**
 * Local, deterministic analysis of the printed kit standing on its own legs (the car is not included):
 * mass properties from the meshes, footprint from every leg foot (vertices within 6 mm of the lowest point; the arch legs end 4 mm above the mid legs), and the
 * static tip angle atan(margin / CoG height).
 */
export function analyzeKit(parts: FinalPart[]): KitAnalysis {
  const mp = combineMassProps(parts.map((p) => p.props));
  let minY = Infinity;
  const lo: [number, number, number] = [Infinity, Infinity, Infinity], hi: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  for (const p of parts) { const b = bounds(p.mesh); for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k]!, b.min[k]!); hi[k] = Math.max(hi[k]!, b.max[k]!); } minY = Math.min(minY, b.min[1]); }
  const contact: [number, number][] = [];
  for (const p of parts) { const P = p.mesh.positions; for (let i = 0; i < P.length; i += 3) if (P[i + 1]! < minY + 0.006) contact.push([P[i]!, P[i + 2]!]); }
  const fp = hull(contact);
  const [cx, cy, cz] = mp.com;
  let margin = Infinity;
  for (let i = 0; i < fp.length; i++) {
    const a = fp[i]!, b = fp[(i + 1) % fp.length]!;
    const ex = b[0] - a[0], ez = b[1] - a[1], len = Math.hypot(ex, ez) || 1;
    margin = Math.min(margin, ((cx - a[0]) * ez - (cz - a[1]) * ex) / len * -1);
  }
  if (fp.length < 3) margin = 0;
  const h = cy - minY;
  const tip = (Math.atan2(Math.max(margin, 0), h) * 180) / Math.PI;
  const heavy = parts.reduce((a, b) => (b.mass > a.mass ? b : a));
  const share = heavy.mass / mp.mass;
  const plateSpare = FINAL.plate.bed - Math.max(FINAL.plate.w, FINAL.plate.d);
  const findings: Finding[] = [
    { ok: tip >= 25, title: `Tips over at ${tip.toFixed(0)}°`, detail: `CoG ${(h * 1000).toFixed(0)} mm above the feet, ${(margin * 1000).toFixed(0)} mm inside the footprint edge. ${tip >= 25 ? 'Stable on its own feet. See Physics Lab for the car + kit.' : 'Low margin: widen the stance or lower the deck.'}` },
    { ok: share < 0.5, title: `${heavy.name} is ${(share * 100).toFixed(0)}% of the mass`, detail: share < 0.5 ? 'Mass is spread across the parts.' : 'Most of the mass sits in one high part; lighter infill there lowers the CoG most.' },
    { ok: FINAL.fit.clearancePerSide >= 0.2, title: `${FINAL.fit.clearancePerSide} mm clip clearance per side`, detail: FINAL.fit.clearancePerSide >= 0.2 ? 'Inside the usual 0.2–0.4 mm for PLA, at the snug end: print one clip first and test it on the board.' : 'Below the usual 0.2–0.4 mm for PLA: the clips may not fit.' },
    { ok: plateSpare >= 3, title: `${plateSpare.toFixed(1)} mm spare on the ${FINAL.plate.bed} mm bed`, detail: plateSpare >= 3 ? 'Fits with room to spare.' : 'Fits, but with almost no margin: check the slicer’s skirt/brim is off.' },
  ];
  return {
    mass: mp.mass,
    com: [cx, cy, cz],
    size: [hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]],
    footprint: fp,
    margin,
    tipAngleDeg: tip,
    inertia: [mp.inertia[0], mp.inertia[4], mp.inertia[8]],
    heaviest: { name: heavy.name, share },
    findings,
  };
}

// ---------------------------------------------------------------- the car with the kit on it

/**
 * Freenove FNK0041 dimensions from the design's CAD script (floor at 0): acrylic plate 230 × 145.6 mm
 * at 65–68 mm; the kit's feet sit on it at 64.5 mm. Wheels and running gear are not in the CAD, so the
 * car is modelled as a solid block from the floor to the plate top, and its wheel contact as the plate outline.
 */
export const CAR = { length: 0.23, width: 0.1456, plateTop: 0.068, kitFeet: 0.0645 };

export function carEnvelope(): Mesh {
  return transformMesh(boxMesh(CAR.length, CAR.plateTop, CAR.width), [0, CAR.plateTop / 2, 0], [0, 0, 0, 1]);
}
export function kitOnCar(parts: FinalPart[]): Mesh {
  return transformMesh(mergeMeshes(parts.map((p) => p.mesh)), [0, CAR.kitFeet, 0], [0, 0, 0, 1]);
}

const SIDE_Q: [number, number, number, number] = [0, Math.SQRT1_2, 0, Math.SQRT1_2]; // 90° about Y
const areaFront = (m: Mesh) => projectedArea(m, [1, 0, 0]);
const areaSide = (m: Mesh) => projectedArea(transformMesh(m, [0, 0, 0], SIDE_Q), [1, 0, 0]);

export interface Stability {
  mass: number;
  cog: [number, number, number];
  tipSideDeg: number;
  tipFwdDeg: number;
  tipBackDeg: number;
  /** Braking deceleration (in g) at which the car pitches onto its nose. */
  brakeG: number;
  frontArea: number;
  sideArea: number;
  /** Crosswind speed that rolls it over, m/s. */
  rollWind: number;
}

/** Rigid-body statics for the car alone and the car with the kit. Car mass and CoG height are inputs (not in the CAD). */
export function carStability(parts: FinalPart[], carMass: number, carCogH: number, rho: number, cd: number): { car: Stability; withKit: Stability } {
  const car = carEnvelope();
  const kit = kitOnCar(parts);
  const km = combineMassProps(parts.map((p) => p.props));
  const kitCog: [number, number, number] = [km.com[0], km.com[1] + CAR.kitFeet, km.com[2]];
  const kitMidY = (() => { const b = bounds(kit); return (b.min[1] + b.max[1]) / 2; })();
  const aCarS = areaSide(car), aCarF = areaFront(car);
  const both = mergeMeshes([car, kit]);
  const aBothS = areaSide(both), aBothF = areaFront(both);
  const g = 9.81, ht = CAR.width / 2, hb = CAR.length / 2;
  const make = (m: number, c: [number, number, number], aF: number, aS: number, hA: number): Stability => {
    const h = c[1];
    const side = ht - Math.abs(c[2]);
    return {
      mass: m, cog: c, frontArea: aF, sideArea: aS,
      tipSideDeg: (Math.atan2(side, h) * 180) / Math.PI,
      tipFwdDeg: (Math.atan2(hb - c[0], h) * 180) / Math.PI,
      tipBackDeg: (Math.atan2(hb + c[0], h) * 180) / Math.PI,
      brakeG: (hb - c[0]) / h,
      rollWind: Math.sqrt((2 * m * g * side) / (rho * cd * aS * hA)),
    };
  };
  const m2 = carMass + km.mass;
  const c2: [number, number, number] = [0, 1, 2].map((k) => ((k === 1 ? carCogH : 0) * carMass + kitCog[k]! * km.mass) / m2) as [number, number, number];
  // centre of pressure height ≈ area-weighted centroid of the side profile (car block at half its height, kit at its mid-height)
  const kitS = Math.max(aBothS - aCarS, 0);
  const hA2 = (aCarS * (CAR.plateTop / 2) + kitS * kitMidY) / (aCarS + kitS);
  return {
    car: make(carMass, [0, carCogH, 0], aCarF, aCarS, CAR.plateTop / 2),
    withKit: make(m2, c2, aBothF, aBothS, hA2),
  };
}

export const combinedKitMass = (parts: FinalPart[]) => parts.reduce((s, p) => s + p.mass, 0);
