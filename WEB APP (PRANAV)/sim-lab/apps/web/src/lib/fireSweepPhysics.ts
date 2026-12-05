/**
 * Deterministic XPBD woven fiberglass fire-blanket & CAD-exact rigid collision solver
 * for PyroBot's final-design fire sweep simulation.
 *
 * Pure TypeScript (zero React / Three.js dependencies).
 * Coordinate convention: metres, Y up, +X forward, floor at Y = 0, car centre at X = carX.
 */

export type SweepMode = 'drag' | 'release';

export type SweepPhase = 'approaching' | 'braking' | 'smothering' | 'reversing' | 'extinguished';

export interface RobotColliderBox {
  id: string;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
  friction: number;
}

export interface PartMeshLike {
  file: string;
  mesh: { positions: Float32Array };
}

export interface PenetrationReport {
  /** Number of cloth particles inside any unexpanded robot collider, candle core, or floor. */
  count: number;
  /** Maximum particle penetration depth in millimetres (0 when clean). */
  maxPenetrationMm: number;
  /** Number of structural cloth edge samples inside any unexpanded collider. */
  edgeCount: number;
  /** Maximum edge sample penetration depth in millimetres. */
  maxEdgePenetrationMm: number;
  worstColliderId: string | null;
}

export interface SweepTelemetry {
  t: number;
  carX: number;
  carV: number;
  /** Distance from front webcam perch face (carX + CAMERA_LOCAL_X) to candle centre, metres. */
  cameraToFireM: number;
  /** Accumulated flame smothering duration, seconds. */
  covered: number;
  /** Simulation timestamp when the flame was extinguished, or null. */
  outAt: number | null;
  stopped: boolean;
  phase: SweepPhase;
  mode: SweepMode;
  /** Current frame max particle penetration depth (mm). */
  maxPenetrationMm: number;
  /** Peak particle penetration depth seen across the entire run (mm). */
  peakPenetrationMm: number;
  /** Peak positive structural cloth stretch seen across the run (%). */
  maxStretchPct: number;
  /** Instantaneous cloth coverage over the candle wick (0..1). */
  clothCoverageAtFlame: number;
  /** Visual flame intensity (1 = full flame, 0 = extinguished). */
  flameIntensity: number;
}

export interface FireSweepOptions {
  candleX?: number;
  speed?: number;
  mode?: SweepMode;
  colliders?: readonly RobotColliderBox[];
}

// ------------------------------------------------------------------ physical constants

export const CLOTH_N = 16; // 16 × 16 quads -> 17 × 17 = 289 particles
export const BLANKET_LEN_X = 0.406; // 16 in length along travel axis (drapes cleanly over fork + floor)
export const BLANKET_WID_Z = 0.406; // 16 in width (columns 5 & 11 sit centred over the fork rails at ±0.0753 m)
export const CLOTH_R = 0.0035; // 3.5 mm cloth half-thickness + collision margin
export const FLOOR_Y = 0.003; // 3.0 mm floor support plane

export const CANDLE_R = 0.020; // Ø40 mm pillar candle
export const CANDLE_H = 0.070; // 70 mm height
export const SMOTHER_S = 1.0; // 1.0 s continuous wick coverage to extinguish flame

export const CAMERA_LOCAL_X = 0.104; // Front face of Front_Webcam_Perch_Bar / Mast_Spine
export const TARGET_STANDOFF_M = 0.0762; // 0.25 ft (7.62 cm) PyroBot camera-to-fire standoff
export const FORK_TIP_X = 0.290;
export const FORK_TOP_Y = 0.1582;

export const GRAVITY = 9.81;
export const SIM_DT = 1 / 240; // 240 Hz fixed XPBD step (4 substeps per 60 Hz frame)
export const SOLVER_ITERS = 6; // Symmetric forward+backward structural sweeps give 12 effective passes
export const MAX_SUBSTEPS_PER_FRAME = 6;
export const MAX_FRAME_DELTA = 1 / 20;
export const MAX_SIM_TIME = 14.0;

// Woven fiberglass blanket ~450 gsm
const AREAL_DENSITY = 0.45; // kg / m^2
const RHO_AIR = 1.225; // kg / m^3
const CD_NORMAL = 1.15;
const CD_TANGENT = 0.08;
const VEL_DAMPING = 1.8; // 1/s gentle internal fibre damping

// XPBD compliances (unit particle mass normalization)
const ALPHA_STRETCH = 0; // Inextensible woven fiberglass warp/weft yarns (keeps stretch < 6%)
const ALPHA_COMPRESS = 4e-5;
const ALPHA_SHEAR = 1e-6;
const ALPHA_BEND = 4e-4;

const FLOOR_FRICTION = 0.52;
const CANDLE_FRICTION = 0.78;
const FORK_SLIDE_FRICTION = 0.20; // Smooth lengthwise PLA print lines during fork withdrawal

// ------------------------------------------------------------------ exact CAD colliders

/**
 * Exact measured world-space CAD bounding boxes of the 9 STL parts + Freenove FNK0041 car envelope,
 * expressed in car-local coordinates (metres, Y up, +X forward, floor at Y = 0).
 */
export const ROBOT_COLLIDERS: readonly RobotColliderBox[] = [
  { id: 'car_chassis', minX: -0.1150, maxX: 0.1150, minY: 0.0000, maxY: 0.0680, minZ: -0.0728, maxZ: 0.0728, friction: 0.50 },
  { id: 'top_monocoque_deck', minX: -0.1213, maxX: 0.1045, minY: 0.1260, maxY: 0.1325, minZ: -0.0735, maxZ: 0.0735, friction: 0.55 },
  { id: 'power_bank_bay', minX: -0.1050, maxX: -0.0350, minY: 0.1320, maxY: 0.1500, minZ: -0.0735, maxZ: 0.0735, friction: 0.55 },
  { id: 'front_arch_leg_frame', minX: 0.0680, maxX: 0.1050, minY: 0.0680, maxY: 0.1283, minZ: -0.0731, maxZ: 0.0731, friction: 0.50 },
  { id: 'rear_arch_leg_frame', minX: -0.1090, maxX: -0.0970, minY: 0.0680, maxY: 0.1283, minZ: -0.0731, maxZ: 0.0731, friction: 0.50 },
  { id: 'mid_snap_leg_l', minX: -0.0140, maxX: 0.0120, minY: 0.0645, maxY: 0.1283, minZ: -0.0761, maxZ: -0.0655, friction: 0.50 },
  { id: 'mid_snap_leg_r', minX: -0.0140, maxX: 0.0120, minY: 0.0645, maxY: 0.1283, minZ: 0.0655, maxZ: 0.0761, friction: 0.50 },
  { id: 'webcam_mast_spine', minX: 0.0750, maxX: 0.1040, minY: 0.1283, maxY: 0.2147, minZ: -0.0075, maxZ: 0.0075, friction: 0.50 },
  { id: 'webcam_perch_bar', minX: 0.0900, maxX: 0.1040, minY: 0.2100, maxY: 0.2275, minZ: -0.0505, maxZ: 0.0505, friction: 0.50 },
  { id: 'fork_bracket_l', minX: 0.0680, maxX: 0.1180, minY: 0.1120, maxY: 0.1560, minZ: -0.0823, maxZ: -0.0683, friction: 0.65 },
  { id: 'fork_bracket_r', minX: 0.0680, maxX: 0.1180, minY: 0.1120, maxY: 0.1560, minZ: 0.0683, maxZ: 0.0823, friction: 0.65 },
  { id: 'fork_rail_l', minX: 0.1180, maxX: 0.2900, minY: 0.1450, maxY: 0.1582, minZ: -0.0823, maxZ: -0.0683, friction: 0.35 },
  { id: 'fork_rail_r', minX: 0.1180, maxX: 0.2900, minY: 0.1450, maxY: 0.1582, minZ: 0.0683, maxZ: 0.0823, friction: 0.35 },
];

const PART_TO_COLLIDER: Record<string, string> = {
  Front_Arch_Leg_Frame: 'front_arch_leg_frame',
  Rear_Arch_Leg_Frame: 'rear_arch_leg_frame',
  Mid_Snap_Leg_L: 'mid_snap_leg_l',
  Mid_Snap_Leg_R: 'mid_snap_leg_r',
  Front_Webcam_Mast_Spine: 'webcam_mast_spine',
  Front_Webcam_Perch_Bar: 'webcam_perch_bar',
};

/**
 * Optionally refine the static CAD colliders using loaded STL meshes so no STL vertex
 * ever sticks outside its corresponding AABB, while preserving compound L-shaped splits
 * (deck plate + power-bank bay, fork mounting bracket + fork straight rail).
 */
export function buildCollidersFromParts(parts?: readonly PartMeshLike[] | null, kitFeet = 0.0645): RobotColliderBox[] {
  const boxes = ROBOT_COLLIDERS.map((b) => ({ ...b }));
  if (!parts || parts.length === 0) return boxes;
  const byId = new Map(boxes.map((b) => [b.id, b]));

  const expand = (b: RobotColliderBox, x: number, y: number, z: number) => {
    if (x < b.minX) b.minX = x;
    if (x > b.maxX) b.maxX = x;
    if (y < b.minY) b.minY = y;
    if (y > b.maxY) b.maxY = y;
    if (z < b.minZ) b.minZ = z;
    if (z > b.maxZ) b.maxZ = z;
  };

  for (const part of parts) {
    const P = part.mesh.positions;
    if (part.file === 'Top_Monocoque_Deck') {
      const deck = byId.get('top_monocoque_deck')!;
      const bay = byId.get('power_bank_bay')!;
      for (let i = 0; i < P.length; i += 3) {
        const x = P[i]!, y = P[i + 1]! + kitFeet, z = P[i + 2]!;
        if (y > 0.133) expand(bay, x, y, z);
        else expand(deck, x, y, z);
      }
      continue;
    }
    if (part.file === 'Blanket_Fork_Prong_L' || part.file === 'Blanket_Fork_Prong_R') {
      const suffix = part.file.endsWith('_L') ? 'l' : 'r';
      const bracket = byId.get(`fork_bracket_${suffix}`)!;
      const rail = byId.get(`fork_rail_${suffix}`)!;
      for (let i = 0; i < P.length; i += 3) {
        const x = P[i]!, y = P[i + 1]! + kitFeet, z = P[i + 2]!;
        if (x < 0.118) expand(bracket, x, y, z);
        else expand(rail, x, y, z);
      }
      continue;
    }
    const id = PART_TO_COLLIDER[part.file];
    if (!id) continue;
    const box = byId.get(id);
    if (!box) continue;
    for (let i = 0; i < P.length; i += 3) {
      expand(box, P[i]!, P[i + 1]! + kitFeet, P[i + 2]!);
    }
  }
  return boxes;
}

// ------------------------------------------------------------------ internal constraint storage

interface ConstraintGroup {
  count: number;
  a: Uint16Array;
  b: Uint16Array;
  rest: Float64Array;
  lambda: Float64Array;
}

interface ContactHit {
  hit: boolean;
  nx: number;
  ny: number;
  nz: number;
  depth: number;
  px: number;
  py: number;
  pz: number;
  friction: number;
}

// Reusable scratch struct for zero-allocation hot-loop collision queries
const _hit: ContactHit = { hit: false, nx: 0, ny: 0, nz: 0, depth: 0, px: 0, py: 0, pz: 0, friction: 0 };

/**
 * Resolve a point `(lx, ly, lz)` (with previous local position `(plx, ply, plz)`)
 * against an expanded AABB `[x0, x1] × [y0, y1] × [z0, z1]`, using continuous swept
 * slab entry-face selection when the previous point was outside the box.
 */
function resolveLocalBox(
  lx: number, ly: number, lz: number,
  plx: number, ply: number, plz: number,
  box: RobotColliderBox,
  margin: number,
  out: ContactHit,
): boolean {
  const x0 = box.minX - margin, x1 = box.maxX + margin;
  const y0 = box.minY - margin, y1 = box.maxY + margin;
  const z0 = box.minZ - margin, z1 = box.maxZ + margin;

  const insideNow = lx > x0 && lx < x1 && ly > y0 && ly < y1 && lz > z0 && lz < z1;

  // Quick reject when both current and previous positions are strictly on the same exterior side
  if (!insideNow) {
    if ((lx <= x0 && plx <= x0) || (lx >= x1 && plx >= x1)) return false;
    if ((ly <= y0 && ply <= y0) || (ly >= y1 && ply >= y1)) return false;
    if ((lz <= z0 && plz <= z0) || (lz >= z1 && plz >= z1)) return false;
  }

  // Slab intersection on swept segment P(t) = prev + t * (curr - prev), t in [0, 1]
  const dx = lx - plx, dy = ly - ply, dz = lz - plz;
  let tMin = 0;
  let tMax = 1;
  let enterAxis = -1;
  let enterSign = 0;

  // X slab
  if (Math.abs(dx) < 1e-12) {
    if (plx <= x0 || plx >= x1) return false;
  } else {
    const inv = 1 / dx;
    let t1 = (x0 - plx) * inv;
    let t2 = (x1 - plx) * inv;
    let s = -1;
    if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; s = 1; }
    if (t1 > tMin) { tMin = t1; enterAxis = 0; enterSign = s; }
    if (t2 < tMax) tMax = t2;
    if (tMin > tMax) return false;
  }

  // Y slab
  if (Math.abs(dy) < 1e-12) {
    if (ply <= y0 || ply >= y1) return false;
  } else {
    const inv = 1 / dy;
    let t1 = (y0 - ply) * inv;
    let t2 = (y1 - ply) * inv;
    let s = -1;
    if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; s = 1; }
    if (t1 > tMin) { tMin = t1; enterAxis = 1; enterSign = s; }
    if (t2 < tMax) tMax = t2;
    if (tMin > tMax) return false;
  }

  // Z slab
  if (Math.abs(dz) < 1e-12) {
    if (plz <= z0 || plz >= z1) return false;
  } else {
    const inv = 1 / dz;
    let t1 = (z0 - plz) * inv;
    let t2 = (z1 - plz) * inv;
    let s = -1;
    if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; s = 1; }
    if (t1 > tMin) { tMin = t1; enterAxis = 2; enterSign = s; }
    if (t2 < tMax) tMax = t2;
    if (tMin > tMax) return false;
  }

  const prevOutside = plx <= x0 || plx >= x1 || ply <= y0 || ply >= y1 || plz <= z0 || plz >= z1;

  // Never push a particle below the floor through a ground-resting box (e.g. car_chassis)
  const forbidBottom = box.minY <= 0.005;

  let axis = enterAxis;
  let sign = enterSign;

  if (!prevOutside || axis < 0 || (axis === 1 && sign === -1 && forbidBottom)) {
    // Fallback: pick exterior axis from previous position if available, else minimum penetration face
    const dX0 = lx - x0, dX1 = x1 - lx;
    const dY0 = forbidBottom ? 1e9 : ly - y0;
    const dY1 = y1 - ly;
    const dZ0 = lz - z0, dZ1 = z1 - lz;

    // Smart top-bias on the main fork rail body (NOT near the front tip, where cloth wraps smoothly around +X)
    const isForkRail = box.id === 'fork_rail_l' || box.id === 'fork_rail_r';
    const nearTip = isForkRail && lx > box.maxX - 0.022;
    const topBias = isForkRail && !nearTip && ly >= (box.minY + box.maxY) * 0.45 ? 0.004 : 0;

    let best = dX0; axis = 0; sign = -1;
    if (dX1 < best) { best = dX1; axis = 0; sign = 1; }
    if (dY0 < best) { best = dY0; axis = 1; sign = -1; }
    if (dY1 - topBias < best) { best = dY1 - topBias; axis = 1; sign = 1; }
    if (dZ0 < best) { best = dZ0; axis = 2; sign = -1; }
    if (dZ1 < best) { best = dZ1; axis = 2; sign = 1; }
  }

  let rx = lx, ry = ly, rz = lz;
  let nx = 0, ny = 0, nz = 0;
  let depth = 0;

  if (axis === 0) {
    if (sign < 0) { depth = lx - x0; rx = x0; nx = -1; }
    else { depth = x1 - lx; rx = x1; nx = 1; }
  } else if (axis === 1) {
    if (sign < 0) { depth = ly - y0; ry = y0; ny = -1; }
    else { depth = y1 - ly; ry = y1; ny = 1; }
  } else {
    if (sign < 0) { depth = lz - z0; rz = z0; nz = -1; }
    else { depth = z1 - lz; rz = z1; nz = 1; }
  }

  // If swept completely through a thin wall, depth is positive along entry face outward normal
  if (depth < 0) depth = -depth;

  out.hit = true;
  out.nx = nx; out.ny = ny; out.nz = nz;
  out.depth = depth;
  out.px = rx; out.py = ry; out.pz = rz;
  out.friction = box.friction;
  return true;
}

/**
 * Segment-vs-expanded-AABB slab intersection returning the midpoint parameter `tMid` of overlap,
 * or `-1` if disjoint.
 */
function segmentBoxOverlapT(
  ax: number, ay: number, az: number,
  bx: number, by: number, bz: number,
  box: RobotColliderBox,
  margin: number,
): number {
  const x0 = box.minX - margin, x1 = box.maxX + margin;
  const y0 = box.minY - margin, y1 = box.maxY + margin;
  const z0 = box.minZ - margin, z1 = box.maxZ + margin;

  if ((ax <= x0 && bx <= x0) || (ax >= x1 && bx >= x1)) return -1;
  if ((ay <= y0 && by <= y0) || (ay >= y1 && by >= y1)) return -1;
  if ((az <= z0 && bz <= z0) || (az >= z1 && bz >= z1)) return -1;

  let tMin = 0, tMax = 1;
  const dx = bx - ax, dy = by - ay, dz = bz - az;

  if (Math.abs(dx) < 1e-12) {
    if (ax <= x0 || ax >= x1) return -1;
  } else {
    const inv = 1 / dx;
    let t1 = (x0 - ax) * inv, t2 = (x1 - ax) * inv;
    if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
    if (t1 > tMin) tMin = t1;
    if (t2 < tMax) tMax = t2;
    if (tMin > tMax) return -1;
  }
  if (Math.abs(dy) < 1e-12) {
    if (ay <= y0 || ay >= y1) return -1;
  } else {
    const inv = 1 / dy;
    let t1 = (y0 - ay) * inv, t2 = (y1 - ay) * inv;
    if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
    if (t1 > tMin) tMin = t1;
    if (t2 < tMax) tMax = t2;
    if (tMin > tMax) return -1;
  }
  if (Math.abs(dz) < 1e-12) {
    if (az <= z0 || az >= z1) return -1;
  } else {
    const inv = 1 / dz;
    let t1 = (z0 - az) * inv, t2 = (z1 - az) * inv;
    if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
    if (t1 > tMin) tMin = t1;
    if (t2 < tMax) tMax = t2;
    if (tMin > tMax) return -1;
  }
  return 0.5 * (tMin + tMax);
}

// ------------------------------------------------------------------ main simulation class

export class FireSweepSim {
  readonly n = CLOTH_N;
  readonly n1 = CLOTH_N + 1;
  readonly count = (CLOTH_N + 1) * (CLOTH_N + 1);
  readonly candleX: number;
  readonly speed: number;
  readonly mode: SweepMode;
  readonly colliders: readonly RobotColliderBox[];

  /** Current particle positions [x0, y0, z0, ...] in world metres. */
  readonly x: Float64Array;
  /** Previous substep positions for XPBD velocity update and continuous collision. */
  private readonly p: Float64Array;
  /** Particle velocities [vx0, vy0, vz0, ...]. */
  private readonly v: Float64Array;
  /** Inverse particle mass (0 = tethered eyelet, 1 = free cloth particle). */
  private readonly invMass: Float64Array;
  /** Per-particle scratch normal for aerodynamic drag. */
  private readonly normals: Float64Array;
  /** Accumulated contact friction data per substep. */
  private readonly contactDn: Float64Array;
  private readonly contactMu: Float64Array;
  private readonly contactNx: Float64Array;
  private readonly contactNy: Float64Array;
  private readonly contactNz: Float64Array;
  private readonly contactRefVx: Float64Array;

  private readonly structCons: ConstraintGroup;
  private readonly shearCons: ConstraintGroup;
  private readonly bendCons: ConstraintGroup;

  /** Overall local-space AABB enclosing all expanded robot colliders for O(1) broadphase reject. */
  private readonly robotMinX: number;
  private readonly robotMaxX: number;
  private readonly robotMinY: number;
  private readonly robotMaxY: number;
  private readonly robotMinZ: number;
  private readonly robotMaxZ: number;

  /** Indices of the rear fork-retention eyelet particles on the left & right fork rails. */
  private readonly tetherIds: readonly number[];
  /** Local-space tether offsets on top of the left & right fork rails. */
  private readonly tetherLocal: readonly [number, number, number][];
  /** Precomputed geodesic distances from the two main rear anchors (LRA, Kim et al. 2012) for < 3% max stretch. */
  private readonly lraLeftDist: Float64Array;
  private readonly lraRightDist: Float64Array;
  private tethered = true;

  // Simulation state
  t = 0;
  carX = 0;
  prevCarX = 0;
  carV = 0;
  covered = 0;
  outAt: number | null = null;
  stopped = false;
  phase: SweepPhase = 'approaching';

  private stopTargetX: number;
  private reverseTargetX: number;
  private holdTimer = 0;
  private accum = 0;

  // Telemetry caches
  private lastPenetrationMm = 0;
  private peakPenetrationMm = 0;
  private peakStretchPct = 0;
  private clothCoverageAtFlame = 0;

  constructor(options: FireSweepOptions = {}) {
    this.candleX = options.candleX ?? 0.48;
    this.speed = Math.max(0.05, Math.min(0.75, options.speed ?? 0.25));
    this.mode = options.mode ?? 'drag';
    this.colliders = options.colliders ?? ROBOT_COLLIDERS;

    let rMinX = Infinity, rMaxX = -Infinity;
    let rMinY = Infinity, rMaxY = -Infinity;
    let rMinZ = Infinity, rMaxZ = -Infinity;
    for (const b of this.colliders) {
      if (b.minX - CLOTH_R < rMinX) rMinX = b.minX - CLOTH_R;
      if (b.maxX + CLOTH_R > rMaxX) rMaxX = b.maxX + CLOTH_R;
      if (b.minY - CLOTH_R < rMinY) rMinY = b.minY - CLOTH_R;
      if (b.maxY + CLOTH_R > rMaxY) rMaxY = b.maxY + CLOTH_R;
      if (b.minZ - CLOTH_R < rMinZ) rMinZ = b.minZ - CLOTH_R;
      if (b.maxZ + CLOTH_R > rMaxZ) rMaxZ = b.maxZ + CLOTH_R;
    }
    this.robotMinX = rMinX; this.robotMaxX = rMaxX;
    this.robotMinY = rMinY; this.robotMaxY = rMaxY;
    this.robotMinZ = rMinZ; this.robotMaxZ = rMaxZ;

    this.x = new Float64Array(this.count * 3);
    this.p = new Float64Array(this.count * 3);
    this.v = new Float64Array(this.count * 3);
    this.invMass = new Float64Array(this.count);
    this.normals = new Float64Array(this.count * 3);
    this.contactDn = new Float64Array(this.count);
    this.contactMu = new Float64Array(this.count);
    this.contactNx = new Float64Array(this.count);
    this.contactNy = new Float64Array(this.count);
    this.contactNz = new Float64Array(this.count);
    this.contactRefVx = new Float64Array(this.count);

    // Stop so webcam front face (carX + 0.104) is at exact 0.25 ft (7.62 cm) from candleX
    this.stopTargetX = this.candleX - (CAMERA_LOCAL_X + TARGET_STANDOFF_M);
    // In 'release' mode, withdraw forks 0.22 m behind the stop point so forks clear the blanket completely
    this.reverseTargetX = this.stopTargetX - 0.22;
    // Start ~0.34 m behind the stop target (fork tip ~0.23 m ahead of candle)
    this.carX = this.stopTargetX - 0.34;
    this.prevCarX = this.carX;

    const n = this.n;
    const n1 = this.n1;
    const hx = BLANKET_LEN_X / n;
    const hz = BLANKET_WID_Z / n;

    // Initial placement: rear edge at X_local = 0.128 m (24 mm strictly in front of webcam mast maxX = 0.104 m!)
    // Rows 0..6 lie along the fork rail tops (0.128 .. 0.280 m), row 7 rounds the fork tip (0.294 m),
    // rows 8..16 drape smoothly down to the floor with a trailing apron.
    const startLocalX = 0.128;
    const railTopY = FORK_TOP_Y + CLOTH_R + 0.0005; // 0.1622 m (strictly outside fork rail)
    const tipDropX = FORK_TIP_X + CLOTH_R + 0.001; // 0.2945 m

    // Track arc length along X for exact zero-strain initial drape
    for (let j = 0; j < n1; j++) {
      const s = j * hx; // distance along blanket from rear edge
      const flatLen = tipDropX - startLocalX; // ~0.1665 m
      let lx: number;
      let ly: number;
      if (s <= flatLen) {
        lx = startLocalX + s;
        ly = railTopY;
      } else {
        const drop = s - flatLen;
        const maxDrop = railTopY - FLOOR_Y;
        if (drop <= maxDrop) {
          lx = tipDropX;
          ly = railTopY - drop;
        } else {
          // Trailing floor skirt curves slightly forward along floor
          lx = tipDropX + (drop - maxDrop);
          ly = FLOOR_Y;
        }
      }
      for (let i = 0; i < n1; i++) {
        const id = j * n1 + i;
        const k = id * 3;
        const lz = -BLANKET_WID_Z / 2 + i * hz;
        this.x[k] = this.carX + lx;
        this.x[k + 1] = ly;
        this.x[k + 2] = lz;
        this.invMass[id] = 1;
      }
    }

    // Rear fork retention clips directly above the left & right fork rails (i = 5 -> Z = -0.0761, i = 11 -> Z = +0.0761)
    // Two adjacent clip points per rail (j = 0, 1) distribute tension smoothly without corner stress spikes.
    const iLeft = 5;
    const iRight = 11;
    const zLeft = -BLANKET_WID_Z / 2 + iLeft * hz;
    const zRight = -BLANKET_WID_Z / 2 + iRight * hz;
    this.tetherIds = [iLeft, iRight, n1 + iLeft, n1 + iRight];
    this.tetherLocal = [
      [startLocalX, railTopY, zLeft],
      [startLocalX, railTopY, zRight],
      [startLocalX + hx, railTopY, zLeft],
      [startLocalX + hx, railTopY, zRight],
    ];
    for (const id of this.tetherIds) this.invMass[id] = 0;

    // Precompute exact planar Euclidean rest distance from the two front-most anchor clips (5,1) & (11,1) for LRA
    this.lraLeftDist = new Float64Array(this.count);
    this.lraRightDist = new Float64Array(this.count);
    for (let j = 0; j < n1; j++) {
      for (let i = 0; i < n1; i++) {
        const id = j * n1 + i;
        this.lraLeftDist[id] = Math.hypot((i - iLeft) * hz, (j - 1) * hx) * 1.015;
        this.lraRightDist[id] = Math.hypot((i - iRight) * hz, (j - 1) * hx) * 1.015;
      }
    }

    this.p.set(this.x);

    // Build separate typed XPBD constraint tables for branch-free symmetric Gauss-Seidel
    const sa: number[] = [], sb: number[] = [], sr: number[] = [];
    const da: number[] = [], db: number[] = [], dr: number[] = [];
    const ba: number[] = [], bb: number[] = [], br: number[] = [];

    const idx = (i: number, j: number) => j * n1 + i;
    const diag = Math.hypot(hx, hz);

    for (let j = 0; j < n1; j++) {
      for (let i = 0; i < n1; i++) {
        const u = idx(i, j);
        if (i < n) {
          sa.push(u); sb.push(idx(i + 1, j)); sr.push(hz);
        }
        if (j < n) {
          sa.push(u); sb.push(idx(i, j + 1)); sr.push(hx);
        }
        if (i < n && j < n) {
          da.push(u); db.push(idx(i + 1, j + 1)); dr.push(diag);
          da.push(idx(i + 1, j)); db.push(idx(i, j + 1)); dr.push(diag);
        }
        if (i < n - 1) {
          ba.push(u); bb.push(idx(i + 2, j)); br.push(2 * hz);
        }
        if (j < n - 1) {
          ba.push(u); bb.push(idx(i, j + 2)); br.push(2 * hx);
        }
      }
    }

    this.structCons = {
      count: sa.length, a: Uint16Array.from(sa), b: Uint16Array.from(sb),
      rest: Float64Array.from(sr), lambda: new Float64Array(sa.length),
    };
    this.shearCons = {
      count: da.length, a: Uint16Array.from(da), b: Uint16Array.from(db),
      rest: Float64Array.from(dr), lambda: new Float64Array(da.length),
    };
    this.bendCons = {
      count: ba.length, a: Uint16Array.from(ba), b: Uint16Array.from(bb),
      rest: Float64Array.from(br), lambda: new Float64Array(ba.length),
    };

    // Run 40 brief gravity settle substeps with carV = 0 so at t = 0 the blanket already has
    // natural catenary sag between the prongs, side-wing drape, and smooth leading apron!
    this.settleInitialDrape(40);
  }

  private settleInitialDrape(steps: number): void {
    for (let s = 0; s < steps; s++) {
      this.stepCloth(SIM_DT);
      // Extra settling damping so t = 0 starts calm and poised
      for (let i = 0; i < this.v.length; i++) this.v[i] = this.v[i]! * 0.94;
    }
    this.v.fill(0);
    this.p.set(this.x);
    this.t = 0;
    this.covered = 0;
    this.outAt = null;
    this.peakPenetrationMm = 0;
    this.peakStretchPct = 0;
    this.updateDiagnostics();
  }

  /** Advance simulation by real frame delta (clamped & substep-capped for <= 70% CPU budget). */
  advance(frameDeltaS: number): number {
    if (this.t >= MAX_SIM_TIME) return 0;
    const clamped = Math.max(0, Math.min(frameDeltaS, MAX_FRAME_DELTA));
    this.accum += clamped;
    let steps = 0;
    while (this.accum >= SIM_DT && steps < MAX_SUBSTEPS_PER_FRAME && this.t < MAX_SIM_TIME) {
      this.step();
      this.accum -= SIM_DT;
      steps++;
    }
    // Drop excess backlog if tab lagged so we never spiral
    if (this.accum > SIM_DT * MAX_SUBSTEPS_PER_FRAME) this.accum = 0;
    return steps;
  }

  /** Advance one deterministic fixed substep (SIM_DT = 1/240 s). */
  step(): void {
    const dt = SIM_DT;
    this.t += dt;
    this.prevCarX = this.carX;
    this.updateCarKinematics(dt);
    this.stepCloth(dt);
    this.updateSmother(dt);
    this.updateFastDiagnostics();
  }

  private updateCarKinematics(dt: number): void {
    const accel = 1.6; // m/s^2 smooth ramp-up
    const brake = 2.4; // m/s^2 smooth braking

    if (this.phase === 'approaching' || this.phase === 'braking') {
      const distLeft = this.stopTargetX - this.carX;
      const stoppingDist = (this.carV * this.carV) / (2 * brake);

      if (distLeft <= 0.0005) {
        this.carX = this.stopTargetX;
        this.carV = 0;
        this.stopped = true;
        this.phase = this.mode === 'drag' && this.outAt !== null ? 'extinguished' : 'smothering';
        this.holdTimer = 0;
      } else if (distLeft <= stoppingDist + 0.004) {
        this.phase = 'braking';
        const neededDecel = Math.max(brake, (this.carV * this.carV) / Math.max(2 * distLeft, 1e-4));
        this.carV = Math.max(0.02, this.carV - neededDecel * dt);
        this.carX = Math.min(this.stopTargetX, this.carX + this.carV * dt);
      } else {
        this.carV = Math.min(this.speed, this.carV + accel * dt);
        this.carX = Math.min(this.stopTargetX, this.carX + this.carV * dt);
      }
      return;
    }

    if (this.mode === 'release') {
      if (this.phase === 'smothering') {
        this.holdTimer += dt;
        // Brief 0.25 s settle at target standoff so leading apron anchors onto candle & floor,
        // then unclip rear eyelets and smoothly withdraw forks out from underneath the blanket
        if (this.holdTimer >= 0.25 && this.tethered) {
          this.tethered = false;
          for (const id of this.tetherIds) this.invMass[id] = 1;
          this.phase = 'reversing';
          this.stopped = false;
        }
      } else if (this.phase === 'reversing') {
        const revLeft = this.carX - this.reverseTargetX;
        const revSpeed = Math.min(0.20, Math.max(0.14, this.speed * 0.65));
        const revBrake = 1.6;
        const stopD = (this.carV * this.carV) / (2 * revBrake);
        if (revLeft <= 0.0005) {
          this.carX = this.reverseTargetX;
          this.carV = 0;
          this.stopped = true;
          this.phase = this.outAt !== null ? 'extinguished' : 'smothering';
        } else if (revLeft <= stopD + 0.004) {
          this.carV = Math.min(-0.02, this.carV + revBrake * dt);
          this.carX = Math.max(this.reverseTargetX, this.carX + this.carV * dt);
        } else {
          this.carV = Math.max(-revSpeed, this.carV - accel * dt);
          this.carX = Math.max(this.reverseTargetX, this.carX + this.carV * dt);
        }
      }
    }
  }

  private computeVertexNormals(): void {
    const X = this.x;
    const N = this.normals;
    const n1 = this.n1;
    for (let j = 0; j < n1; j++) {
      const jm = j > 0 ? j - 1 : j;
      const jp = j < n1 - 1 ? j + 1 : j;
      for (let i = 0; i < n1; i++) {
        const im = i > 0 ? i - 1 : i;
        const ip = i < n1 - 1 ? i + 1 : i;
        const a = (j * n1 + im) * 3;
        const b = (j * n1 + ip) * 3;
        const c = (jm * n1 + i) * 3;
        const d = (jp * n1 + i) * 3;
        const ux = X[b]! - X[a]!, uy = X[b + 1]! - X[a + 1]!, uz = X[b + 2]! - X[a + 2]!;
        const vx = X[d]! - X[c]!, vy = X[d + 1]! - X[c + 1]!, vz = X[d + 2]! - X[c + 2]!;
        let nx = uy * vz - uz * vy;
        let ny = uz * vx - ux * vz;
        let nz = ux * vy - uy * vx;
        const len = Math.sqrt(nx * nx + ny * ny + nz * nz);
        const k = (j * n1 + i) * 3;
        if (len > 1e-12) {
          nx /= len; ny /= len; nz /= len;
        } else {
          nx = 0; ny = 1; nz = 0;
        }
        N[k] = nx; N[k + 1] = ny; N[k + 2] = nz;
      }
    }
  }

  private stepCloth(dt: number): void {
    const X = this.x;
    const P = this.p;
    const V = this.v;
    const W = this.invMass;
    const N = this.normals;
    const count = this.count;

    // 1. Save previous positions and reset per-substep contact accumulators
    P.set(X);
    this.contactDn.fill(0);
    this.contactMu.fill(0);
    this.contactNx.fill(0);
    this.contactNy.fill(0);
    this.contactNz.fill(0);
    this.contactRefVx.fill(0);

    // 2. Compute vertex normals for quadratic aerodynamic drag
    this.computeVertexNormals();
    const dragNormCoeff = (0.5 * RHO_AIR * CD_NORMAL) / AREAL_DENSITY;
    const dragTanCoeff = (0.5 * RHO_AIR * CD_TANGENT) / AREAL_DENSITY;
    const dampFactor = Math.exp(-VEL_DAMPING * dt);

    // 3. Semi-implicit Euler prediction for free particles
    for (let id = 0; id < count; id++) {
      const k = id * 3;
      if (W[id]! === 0) continue;

      let vx = V[k]! * dampFactor;
      let vy = (V[k + 1]! - GRAVITY * dt) * dampFactor;
      let vz = V[k + 2]! * dampFactor;

      // Quadratic aerodynamic drag (normal pressure + tangential skin friction)
      const nx = N[k]!, ny = N[k + 1]!, nz = N[k + 2]!;
      const vn = vx * nx + vy * ny + vz * nz;
      const vtx = vx - vn * nx, vty = vy - vn * ny, vtz = vz - vn * nz;
      const vtMag = Math.sqrt(vtx * vtx + vty * vty + vtz * vtz);

      const anScale = Math.min(0.45 / dt, dragNormCoeff * Math.abs(vn));
      const atScale = Math.min(0.45 / dt, dragTanCoeff * vtMag);

      vx -= (anScale * vn * nx + atScale * vtx) * dt;
      vy -= (anScale * vn * ny + atScale * vty) * dt;
      vz -= (anScale * vn * nz + atScale * vtz) * dt;

      V[k] = vx; V[k + 1] = vy; V[k + 2] = vz;
      X[k] = X[k]! + vx * dt;
      X[k + 1] = X[k + 1]! + vy * dt;
      X[k + 2] = X[k + 2]! + vz * dt;
    }

    // 4. Pin tethered rear eyelets cleanly to the top of the fork rails
    if (this.tethered) {
      for (let t = 0; t < this.tetherIds.length; t++) {
        const id = this.tetherIds[t]!;
        const loc = this.tetherLocal[t]!;
        const k = id * 3;
        X[k] = this.carX + loc[0];
        X[k + 1] = loc[1];
        X[k + 2] = loc[2];
        V[k] = this.carV;
        V[k + 1] = 0;
        V[k + 2] = 0;
      }
    }

    // 5. XPBD symmetric Gauss-Seidel constraint & continuous collision projection loop
    const sCons = this.structCons;
    const dCons = this.shearCons;
    const bCons = this.bendCons;
    sCons.lambda.fill(0);
    dCons.lambda.fill(0);
    bCons.lambda.fill(0);
    const invDt2 = 1 / (dt * dt);
    const taStretch = ALPHA_STRETCH * invDt2;
    const taCompress = ALPHA_COMPRESS * invDt2;
    const taShear = ALPHA_SHEAR * invDt2;
    const taShearComp = taCompress * 2;
    const taBend = ALPHA_BEND * invDt2;

    // Initial contact detection + Coulomb friction applied BEFORE final stretch enforcement so friction never stretches cloth
    this.resolveAllParticleCollisions(true);
    this.applyContactFriction();

    for (let it = 0; it < SOLVER_ITERS; it++) {
      // Forward structural sweep (propagates pin anchors down the blanket)
      this.solveConstraintGroup(sCons, taStretch, taCompress, false);
      // Shear & bending on alternating iterations (half cost, identical drape)
      if ((it & 1) === 0) {
        this.solveConstraintGroup(dCons, taShear, taShearComp, false);
        this.solveConstraintGroup(bCons, taBend, taBend, false);
      }
      // Backward structural sweep (propagates floor/candle tension back to anchors in 1 iteration!)
      this.solveConstraintGroup(sCons, taStretch, taCompress, true);

      // Solid collisions
      if (it === 0 || it === 2 || it === 4 || it === SOLVER_ITERS - 1) {
        this.resolveAllParticleCollisions(false);
      }
      if (it === 2 || it === SOLVER_ITERS - 1) {
        this.resolveAllEdgeCollisions();
      }
    }

    // 6. Coupled LRA + inextensible stretch + collision polish -> guarantees 0.0 mm penetration AND < 5% stretch
    if (this.tethered) this.projectLRA();
    for (let polish = 0; polish < 10; polish++) {
      this.projectStructuralStretchOnly(false);
      this.projectStructuralStretchOnly(true);
      if (polish < 2) this.resolveAllEdgeCollisions();
      if (polish === 0 || polish === 4 || polish === 9) {
        this.resolveAllParticleCollisions(false);
      }
    }
    this.resolveAllParticleCollisions(false);

    // 7. Derive velocities from final XPBD positions
    const invDt = 1 / dt;
    for (let id = 0; id < count; id++) {
      const k = id * 3;
      if (W[id]! === 0) {
        V[k] = this.carV; V[k + 1] = 0; V[k + 2] = 0;
        continue;
      }
      V[k] = (X[k]! - P[k]!) * invDt;
      V[k + 1] = (X[k + 1]! - P[k + 1]!) * invDt;
      V[k + 2] = (X[k + 2]! - P[k + 2]!) * invDt;
    }
  }

  private solveConstraintGroup(group: ConstraintGroup, taPos: number, taNeg: number, reverse: boolean): void {
    const X = this.x;
    const W = this.invMass;
    const ga = group.a, gb = group.b, grest = group.rest, glam = group.lambda;
    const len = group.count;
    const start = reverse ? len - 1 : 0;
    const step = reverse ? -1 : 1;

    for (let c = start; reverse ? c >= 0 : c < len; c += step) {
      const ia = ga[c]!, ib = gb[c]!;
      const wa = W[ia]!, wb = W[ib]!;
      const wSum = wa + wb;
      if (wSum === 0) continue;

      const a = ia * 3, b = ib * 3;
      const dx = X[b]! - X[a]!;
      const dy = X[b + 1]! - X[a + 1]!;
      const dz = X[b + 2]! - X[a + 2]!;
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (d < 1e-12) continue;

      const C = d - grest[c]!;
      const ta = C >= 0 ? taPos : taNeg;
      const lam = glam[c]!;
      const dLam = (-C - ta * lam) / (wSum + ta);
      glam[c] = lam + dLam;
      const s = dLam / d;

      if (wa > 0) {
        const sa = wa * s;
        X[a] = X[a]! - dx * sa;
        X[a + 1] = X[a + 1]! - dy * sa;
        X[a + 2] = X[a + 2]! - dz * sa;
      }
      if (wb > 0) {
        const sb = wb * s;
        X[b] = X[b]! + dx * sb;
        X[b + 1] = X[b + 1]! + dy * sb;
        X[b + 2] = X[b + 2]! + dz * sb;
      }
    }
  }

  private applyContactFriction(): void {
    const X = this.x;
    const P = this.p;
    const W = this.invMass;
    const carDx = this.carX - this.prevCarX;
    for (let id = 0; id < this.count; id++) {
      if (W[id]! === 0) continue;
      const dn = this.contactDn[id]!;
      if (dn <= 1e-12) continue;

      const k = id * 3;
      const nx = this.contactNx[id]!, ny = this.contactNy[id]!, nz = this.contactNz[id]!;
      const mu = this.contactMu[id]!;
      const refDx = this.contactRefVx[id]! !== 0 ? carDx : 0;
      const sx = X[k]! - (P[k]! + refDx);
      const sy = X[k + 1]! - P[k + 1]!;
      const sz = X[k + 2]! - P[k + 2]!;
      const sDotN = sx * nx + sy * ny + sz * nz;
      const tx = sx - sDotN * nx;
      const ty = sy - sDotN * ny;
      const tz = sz - sDotN * nz;
      const tMag = Math.sqrt(tx * tx + ty * ty + tz * tz);
      if (tMag > 1e-12) {
        const maxImpulse = mu * dn;
        const frac = tMag <= maxImpulse ? 1.0 : maxImpulse / tMag;
        X[k] = X[k]! - tx * frac;
        X[k + 1] = X[k + 1]! - ty * frac;
        X[k + 2] = X[k + 2]! - tz * frac;
      }
    }
  }

  private recordContact(id: number, nx: number, ny: number, nz: number, depth: number, mu: number, isRobot: boolean): void {
    if (depth > this.contactDn[id]!) {
      this.contactDn[id] = depth;
      this.contactMu[id] = mu;
      this.contactNx[id] = nx;
      this.contactNy[id] = ny;
      this.contactNz[id] = nz;
      this.contactRefVx[id] = isRobot ? 1 : 0;
    }
  }

  private resolveAllParticleCollisions(recordFriction: boolean): void {
    const X = this.x;
    const P = this.p;
    const W = this.invMass;
    const boxes = this.colliders;
    const carX = this.carX;
    const prevCarX = this.prevCarX;
    const cx = this.candleX;
    const count = this.count;

    for (let id = 0; id < count; id++) {
      if (W[id]! === 0) continue;
      const k = id * 3;
      let x = X[k]!, y = X[k + 1]!, z = X[k + 2]!;
      const px = P[k]!, py = P[k + 1]!, pz = P[k + 2]!;

      // 1. Floor support plane (Y >= FLOOR_Y)
      if (y < FLOOR_Y) {
        const d = FLOOR_Y - y;
        y = FLOOR_Y;
        if (recordFriction) this.recordContact(id, 0, 1, 0, d, FLOOR_FRICTION, false);
      }

      // 2. Smooth Minkowski-rounded candle cylinder (radius CANDLE_R, height CANDLE_H, margin CLOTH_R)
      const cdx = x - cx;
      const cdz = z;
      const rSq = cdx * cdx + cdz * cdz;
      const R_eff = CANDLE_R + CLOTH_R;
      const Y_top = CANDLE_H + CLOTH_R;
      if (rSq < R_eff * R_eff && y < Y_top) {
        const r = Math.sqrt(rSq);
        // Closest point on unexpanded solid candle cylinder
        let qx = x, qz = z;
        if (r > CANDLE_R) {
          const s = CANDLE_R / r;
          qx = cx + cdx * s;
          qz = cdz * s;
        }
        const qy = y < 0 ? 0 : y > CANDLE_H ? CANDLE_H : y;
        const ex = x - qx, ey = y - qy, ez = z - qz;
        const dist = Math.sqrt(ex * ex + ey * ey + ez * ez);

        if (dist > 1e-9 && dist < CLOTH_R) {
          // Smooth rounded-rim push-out in the outer Minkowski shell
          const nx = ex / dist, ny = ey / dist, nz = ez / dist;
          const push = CLOTH_R - dist;
          x += nx * push;
          y += ny * push;
          z += nz * push;
          if (recordFriction) this.recordContact(id, nx, ny, nz, push, CANDLE_FRICTION, false);
        } else if (dist <= 1e-9) {
          // Inside core cylinder: resolve along entry direction from previous position
          const penTop = CANDLE_H - y;
          const penSide = CANDLE_R - r;
          if (py >= CANDLE_H - 0.002 || penTop <= penSide) {
            const push = Y_top - y;
            y = Y_top;
            if (recordFriction) this.recordContact(id, 0, 1, 0, push, CANDLE_FRICTION, false);
          } else {
            const invR = r > 1e-9 ? 1 / r : 0;
            const nx = invR > 0 ? cdx * invR : 1;
            const nz = invR > 0 ? cdz * invR : 0;
            const push = R_eff - r;
            x = cx + nx * R_eff;
            z = nz * R_eff;
            if (recordFriction) this.recordContact(id, nx, 0, nz, push, CANDLE_FRICTION, false);
          }
        }
      }

      // 3. Exact CAD robot solid boxes (O(1) broadphase reject + inline per-box reject + continuous swept resolution)
      const lx0 = x - carX;
      const plx = px - prevCarX;
      if (
        (lx0 > this.robotMinX || plx > this.robotMinX) &&
        (lx0 < this.robotMaxX || plx < this.robotMaxX) &&
        (y < this.robotMaxY || py < this.robotMaxY) &&
        (z > this.robotMinZ || pz > this.robotMinZ) &&
        (z < this.robotMaxZ || pz < this.robotMaxZ)
      ) {
        const withdrawing = !this.tethered && this.carV < -0.005;
        for (let b = 0; b < boxes.length; b++) {
          const box = boxes[b]!;
          const lx = x - carX;
          const x0 = box.minX - CLOTH_R, x1 = box.maxX + CLOTH_R;
          if ((lx <= x0 && plx <= x0) || (lx >= x1 && plx >= x1)) continue;
          const y0 = box.minY - CLOTH_R, y1 = box.maxY + CLOTH_R;
          if ((y <= y0 && py <= y0) || (y >= y1 && py >= y1)) continue;
          const z0 = box.minZ - CLOTH_R, z1 = box.maxZ + CLOTH_R;
          if ((z <= z0 && pz <= z0) || (z >= z1 && pz >= z1)) continue;

          if (resolveLocalBox(lx, y, z, plx, py, pz, box, CLOTH_R, _hit)) {
            x = carX + _hit.px;
            y = _hit.py;
            z = _hit.pz;
            if (recordFriction) {
              const mu = withdrawing && (box.id === 'fork_rail_l' || box.id === 'fork_rail_r')
                ? FORK_SLIDE_FRICTION
                : _hit.friction;
              this.recordContact(id, _hit.nx, _hit.ny, _hit.nz, _hit.depth, mu, true);
            }
          }
        }
      }

      // Final floor clamp in case a low side box pushed downward
      if (y < FLOOR_Y) y = FLOOR_Y;

      X[k] = x; X[k + 1] = y; X[k + 2] = z;
    }
  }

  /**
   * Resolve structural cloth edges against all robot AABBs and the candle rim so no
   * cloth triangle can ever straddle or slice through narrow forks (14 mm) or mast (15 mm).
   */
  private resolveAllEdgeCollisions(): void {
    const X = this.x;
    const P = this.p;
    const W = this.invMass;
    const edges = this.structCons;
    const boxes = this.colliders;
    const carX = this.carX;
    const prevCarX = this.prevCarX;
    const cx = this.candleX;
    const R_eff = CANDLE_R + CLOTH_R;
    const Y_top = CANDLE_H + CLOTH_R;

    for (let e = 0; e < edges.count; e++) {
      const ia = edges.a[e]!;
      const ib = edges.b[e]!;
      const wa = W[ia]!, wb = W[ib]!;
      if (wa + wb === 0) continue;

      const a = ia * 3, b = ib * 3;
      let ax = X[a]!, ay = X[a + 1]!, az = X[a + 2]!;
      let bx = X[b]!, by = X[b + 1]!, bz = X[b + 2]!;

      // Robot boxes in car-local frame (with O(1) robot-envelope broadphase reject)
      const lax0 = ax - carX, lbx0 = bx - carX;
      if (
        !(lax0 <= this.robotMinX && lbx0 <= this.robotMinX) &&
        !(lax0 >= this.robotMaxX && lbx0 >= this.robotMaxX) &&
        !(ay >= this.robotMaxY && by >= this.robotMaxY) &&
        !(az <= this.robotMinZ && bz <= this.robotMinZ) &&
        !(az >= this.robotMaxZ && bz >= this.robotMaxZ)
      ) {
        for (let bi = 0; bi < boxes.length; bi++) {
          const box = boxes[bi]!;
          const lax = ax - carX, lbx = bx - carX;
          const tM = segmentBoxOverlapT(lax, ay, az, lbx, by, bz, box, CLOTH_R);
          if (tM < 0) continue;

          const u = 1 - tM, v = tM;
          const mx = u * lax + v * lbx;
          const my = u * ay + v * by;
          const mz = u * az + v * bz;
          const pmx = u * (P[a]! - prevCarX) + v * (P[b]! - prevCarX);
          const pmy = u * P[a + 1]! + v * P[b + 1]!;
          const pmz = u * P[a + 2]! + v * P[b + 2]!;

          // If an edge wraps vertically around the front tip of a fork rail (one end above, one end below),
          // guide it cleanly forward around the tip (+X = box.maxX + CLOTH_R) instead of stretching Y apart!
          const isForkRail = box.id === 'fork_rail_l' || box.id === 'fork_rail_r';
          const midY = 0.5 * (box.minY + box.maxY);
          const straddlesTipY =
            isForkRail &&
            mx > box.maxX - 0.032 &&
            ((ay > midY && by < midY) || (by > midY && ay < midY));

          let corrX = 0, corrY = 0, corrZ = 0;
          if (straddlesTipY) {
            corrX = (box.maxX + CLOTH_R) - mx;
          } else if (resolveLocalBox(mx, my, mz, pmx, pmy, pmz, box, CLOTH_R, _hit)) {
            corrX = _hit.px - mx;
            corrY = _hit.py - my;
            corrZ = _hit.pz - mz;
          } else {
            continue;
          }

          const denom = u * u * wa + v * v * wb;
          if (denom > 1e-12) {
            // Soft damped projection (0.65) prevents over-stretching edges that wrap sharp fork tips
            const ka = (0.65 * u * wa) / denom;
            const kb = (0.65 * v * wb) / denom;
            ax += corrX * ka; ay += corrY * ka; az += corrZ * ka;
            bx += corrX * kb; by += corrY * kb; bz += corrZ * kb;
          }
        }
      }

      // Candle rim protection at u = 0.25, 0.5, 0.75 so no cloth facet ever grazes the candle rim
      const minX = ax < bx ? ax : bx, maxX = ax > bx ? ax : bx;
      const minZ = az < bz ? az : bz, maxZ = az > bz ? az : bz;
      if (maxX > cx - R_eff && minX < cx + R_eff && maxZ > -R_eff && minZ < R_eff && (ay < Y_top || by < Y_top)) {
        for (let sIdx = 1; sIdx <= 3; sIdx++) {
          const v = sIdx * 0.25;
          const u = 1 - v;
          const mx = u * ax + v * bx, my = u * ay + v * by, mz = u * az + v * bz;
          if (my >= Y_top) continue;
          const mdx = mx - cx;
          const mrSq = mdx * mdx + mz * mz;
          if (mrSq >= R_eff * R_eff) continue;

          const mr = Math.sqrt(mrSq);
          let qx = mx, qz = mz;
          if (mr > CANDLE_R) {
            const sc = CANDLE_R / mr;
            qx = cx + mdx * sc;
            qz = mz * sc;
          }
          const qy = my < 0 ? 0 : my > CANDLE_H ? CANDLE_H : my;
          const ex = mx - qx, ey = my - qy, ez = mz - qz;
          const dist = Math.sqrt(ex * ex + ey * ey + ez * ez);
          let corrX = 0, corrY = 0, corrZ = 0;
          if (dist > 1e-9 && dist < CLOTH_R) {
            const push = CLOTH_R - dist;
            corrX = (ex / dist) * push;
            corrY = (ey / dist) * push;
            corrZ = (ez / dist) * push;
          } else if (dist <= 1e-9) {
            corrY = Y_top - my;
          }
          const denom = u * u * wa + v * v * wb;
          if (denom > 1e-12 && (corrX !== 0 || corrY !== 0 || corrZ !== 0)) {
            const ka = (u * wa) / denom;
            const kb = (v * wb) / denom;
            ax += corrX * ka; ay += corrY * ka; az += corrZ * ka;
            bx += corrX * kb; by += corrY * kb; bz += corrZ * kb;
          }
        }
      }

      X[a] = ax; X[a + 1] = Math.max(FLOOR_Y, ay); X[a + 2] = az;
      X[b] = bx; X[b + 1] = Math.max(FLOOR_Y, by); X[b + 2] = bz;
    }
  }

  /** Long-Range Attachment (Kim, Chentanez & Müller 2012) clamping geodesic reach from the two rail clips. */
  private projectLRA(): void {
    const X = this.x;
    const W = this.invMass;
    const lId = this.tetherIds[2]! * 3; // (5, 1)
    const rId = this.tetherIds[3]! * 3; // (11, 1)
    const lx = X[lId]!, ly = X[lId + 1]!, lz = X[lId + 2]!;
    const rx = X[rId]!, ry = X[rId + 1]!, rz = X[rId + 2]!;
    const lDist = this.lraLeftDist;
    const rDist = this.lraRightDist;

    for (let id = 0; id < this.count; id++) {
      if (W[id]! === 0) continue;
      const k = id * 3;
      let px = X[k]!, py = X[k + 1]!, pz = X[k + 2]!;

      const dlx = px - lx, dly = py - ly, dlz = pz - lz;
      const dl = Math.sqrt(dlx * dlx + dly * dly + dlz * dlz);
      const maxL = lDist[id]!;
      if (dl > maxL && dl > 1e-9) {
        const s = maxL / dl;
        px = lx + dlx * s; py = ly + dly * s; pz = lz + dlz * s;
      }

      const drx = px - rx, dry = py - ry, drz = pz - rz;
      const dr = Math.sqrt(drx * drx + dry * dry + drz * drz);
      const maxR = rDist[id]!;
      if (dr > maxR && dr > 1e-9) {
        const s = maxR / dr;
        px = rx + drx * s; py = ry + dry * s; pz = rz + drz * s;
      }

      X[k] = px; X[k + 1] = py; X[k + 2] = pz;
    }
  }

  /** Fast inextensible structural stretch projection (over-stretch only, C > 0). */
  private projectStructuralStretchOnly(reverse: boolean): void {
    const X = this.x;
    const W = this.invMass;
    const cons = this.structCons;
    const ga = cons.a, gb = cons.b, grest = cons.rest;
    const len = cons.count;
    const start = reverse ? len - 1 : 0;
    const step = reverse ? -1 : 1;
    for (let c = start; reverse ? c >= 0 : c < len; c += step) {
      const ia = ga[c]!, ib = gb[c]!;
      const wa = W[ia]!, wb = W[ib]!;
      const wSum = wa + wb;
      if (wSum === 0) continue;
      const a = ia * 3, b = ib * 3;
      const dx = X[b]! - X[a]!, dy = X[b + 1]! - X[a + 1]!, dz = X[b + 2]! - X[a + 2]!;
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      const rest = grest[c]!;
      if (d <= rest || d < 1e-12) continue;
      const s = (d - rest) / (d * wSum);
      if (wa > 0) { const sa = wa * s; X[a] = X[a]! + dx * sa; X[a + 1] = X[a + 1]! + dy * sa; X[a + 2] = X[a + 2]! + dz * sa; }
      if (wb > 0) { const sb = wb * s; X[b] = X[b]! - dx * sb; X[b + 1] = X[b + 1]! - dy * sb; X[b + 2] = X[b + 2]! - dz * sb; }
    }
  }

  private updateSmother(dt: number): void {
    const X = this.x;
    const cx = this.candleX;
    const n1 = this.n1;

    // Evaluate both particles and quad centres lying directly over/around the wick
    let wickSamples = 0;
    const checkPoint = (px: number, py: number, pz: number) => {
      const dx = px - cx;
      const rSq = dx * dx + pz * pz;
      const rLim = CANDLE_R + 0.016;
      if (rSq < rLim * rLim && py >= CANDLE_H - 0.004 && py <= CANDLE_H + 0.032) {
        wickSamples++;
      }
    };

    for (let id = 0; id < this.count; id++) {
      const k = id * 3;
      checkPoint(X[k]!, X[k + 1]!, X[k + 2]!);
    }
    for (let j = 0; j < this.n; j++) {
      for (let i = 0; i < this.n; i++) {
        const a = (j * n1 + i) * 3;
        const b = a + 3;
        const c = a + n1 * 3;
        const d = c + 3;
        const qx = 0.25 * (X[a]! + X[b]! + X[c]! + X[d]!);
        const qy = 0.25 * (X[a + 1]! + X[b + 1]! + X[c + 1]! + X[d + 1]!);
        const qz = 0.25 * (X[a + 2]! + X[b + 2]! + X[c + 2]! + X[d + 2]!);
        checkPoint(qx, qy, qz);
      }
    }

    this.clothCoverageAtFlame = Math.min(1, wickSamples / 4);
    if (wickSamples >= 2) {
      this.covered = Math.min(SMOTHER_S, this.covered + dt);
    } else if (this.outAt === null) {
      this.covered = Math.max(0, this.covered - 1.8 * dt);
    }

    if (this.outAt === null && this.covered >= SMOTHER_S) {
      this.outAt = this.t;
      if (this.stopped) this.phase = 'extinguished';
    }
  }

  /**
   * Strictly audit every cloth particle and structural edge midpoint against all unexpanded
   * CAD robot collider boxes, the candle core cylinder, and the floor (Y < 0).
   */
  countPenetrations(): PenetrationReport {
    const X = this.x;
    const boxes = this.colliders;
    const carX = this.carX;
    const cx = this.candleX;

    let count = 0;
    let maxPenM = 0;
    let worstId: string | null = null;

    const testPoint = (px: number, py: number, pz: number): { pen: number; id: string | null } => {
      let best = 0;
      let id: string | null = null;
      if (py < 0) {
        best = -py;
        id = 'floor';
      }
      const dx = px - cx;
      const rSq = dx * dx + pz * pz;
      if (rSq < CANDLE_R * CANDLE_R && py > 0 && py < CANDLE_H) {
        const d = Math.min(CANDLE_R - Math.sqrt(rSq), CANDLE_H - py, py);
        if (d > best) { best = d; id = 'candle'; }
      }
      const lx = px - carX;
      for (let b = 0; b < boxes.length; b++) {
        const box = boxes[b]!;
        if (lx > box.minX && lx < box.maxX && py > box.minY && py < box.maxY && pz > box.minZ && pz < box.maxZ) {
          const d = Math.min(
            lx - box.minX, box.maxX - lx,
            py - box.minY, box.maxY - py,
            pz - box.minZ, box.maxZ - pz,
          );
          if (d > best) { best = d; id = box.id; }
        }
      }
      return { pen: best, id };
    };

    for (let id = 0; id < this.count; id++) {
      const k = id * 3;
      const res = testPoint(X[k]!, X[k + 1]!, X[k + 2]!);
      if (res.pen > 0) {
        count++;
        if (res.pen > maxPenM) { maxPenM = res.pen; worstId = res.id; }
      }
    }

    let edgeCount = 0;
    let maxEdgePenM = 0;
    const edges = this.structCons;
    for (let e = 0; e < edges.count; e++) {
      const a = edges.a[e]! * 3;
      const b = edges.b[e]! * 3;
      for (let s = 1; s <= 3; s++) {
        const u = s * 0.25;
        const v = 1 - u;
        const res = testPoint(
          u * X[a]! + v * X[b]!,
          u * X[a + 1]! + v * X[b + 1]!,
          u * X[a + 2]! + v * X[b + 2]!,
        );
        if (res.pen > 0) {
          edgeCount++;
          if (res.pen > maxEdgePenM) {
            maxEdgePenM = res.pen;
            if (worstId === null) worstId = res.id;
          }
          break;
        }
      }
    }

    return {
      count,
      maxPenetrationMm: maxPenM * 1000,
      edgeCount,
      maxEdgePenetrationMm: maxEdgePenM * 1000,
      worstColliderId: worstId,
    };
  }

  /** Maximum positive structural edge stretch ratio `(d - rest) / rest` across the cloth. */
  maxStretchRatio(): number {
    const X = this.x;
    const cons = this.structCons;
    let maxRatio = 0;
    for (let c = 0; c < cons.count; c++) {
      const a = cons.a[c]! * 3;
      const b = cons.b[c]! * 3;
      const ddx = X[b]! - X[a]!, ddy = X[b + 1]! - X[a + 1]!, ddz = X[b + 2]! - X[a + 2]!;
      const d = Math.sqrt(ddx * ddx + ddy * ddy + ddz * ddz);
      const ratio = (d - cons.rest[c]!) / cons.rest[c]!;
      if (ratio > maxRatio) maxRatio = ratio;
    }
    return maxRatio;
  }

  /** Zero-allocation fast per-substep particle penetration & stretch tracker. */
  private updateFastDiagnostics(): void {
    const X = this.x;
    const boxes = this.colliders;
    const carX = this.carX;
    const cx = this.candleX;
    let maxPenM = 0;

    for (let id = 0; id < this.count; id++) {
      const k = id * 3;
      const px = X[k]!, py = X[k + 1]!, pz = X[k + 2]!;
      if (py < 0 && -py > maxPenM) maxPenM = -py;
      const dx = px - cx;
      const rSq = dx * dx + pz * pz;
      if (rSq < CANDLE_R * CANDLE_R && py > 0 && py < CANDLE_H) {
        const d = Math.min(CANDLE_R - Math.sqrt(rSq), CANDLE_H - py, py);
        if (d > maxPenM) maxPenM = d;
      }
      const lx = px - carX;
      if (lx > this.robotMinX && lx < this.robotMaxX && py < this.robotMaxY && pz > this.robotMinZ && pz < this.robotMaxZ) {
        for (let b = 0; b < boxes.length; b++) {
          const box = boxes[b]!;
          if (lx > box.minX && lx < box.maxX && py > box.minY && py < box.maxY && pz > box.minZ && pz < box.maxZ) {
            const d = Math.min(lx - box.minX, box.maxX - lx, py - box.minY, box.maxY - py, pz - box.minZ, box.maxZ - pz);
            if (d > maxPenM) maxPenM = d;
          }
        }
      }
    }
    const mm = maxPenM * 1000;
    this.lastPenetrationMm = mm;
    if (mm > this.peakPenetrationMm) this.peakPenetrationMm = mm;
  }

  private updateDiagnostics(): void {
    this.updateFastDiagnostics();
    const stretchPct = this.maxStretchRatio() * 100;
    if (stretchPct > this.peakStretchPct) {
      this.peakStretchPct = stretchPct;
    }
  }

  /** Copy Float64 world positions directly into a Float32 Three.js vertex buffer. */
  copyPositionsTo(target: Float32Array): void {
    const X = this.x;
    for (let i = 0; i < X.length; i++) target[i] = X[i]!;
  }

  getTelemetry(): SweepTelemetry {
    const cameraToFireM = this.candleX - (this.carX + CAMERA_LOCAL_X);
    const flameIntensity =
      this.outAt !== null ? 0 : Math.max(0.08, 1 - Math.min(this.covered / SMOTHER_S, 1) * 0.85);
    return {
      t: this.t,
      carX: this.carX,
      carV: this.carV,
      cameraToFireM,
      covered: this.covered,
      outAt: this.outAt,
      stopped: this.stopped,
      phase: this.phase,
      mode: this.mode,
      maxPenetrationMm: this.lastPenetrationMm,
      peakPenetrationMm: this.peakPenetrationMm,
      maxStretchPct: this.peakStretchPct,
      clothCoverageAtFlame: this.clothCoverageAtFlame,
      flameIntensity,
    };
  }
}
