import type { Vec3 } from '@lab/schema';
import { bounds, projectedArea, surfaceArea, type Mesh } from './mesh';

/** Air at 20 °C, sea level. */
export const AIR = { rho: 1.204, mu: 1.81e-5 };

/** Air density from altitude (m) and temperature (°C), ISA troposphere. */
export function airDensity(altitude = 0, tempC = 20): number {
  const T = tempC + 273.15;
  const p = 101325 * (1 - 2.25577e-5 * altitude) ** 5.25588;
  return p / (287.05 * T);
}

export interface DragShape {
  id: string;
  label: string;
  cd: number;
  /** literature source for the coefficient */
  ref: string;
}

/** Reference drag coefficients (subcritical Re, 1e4–1e5) used when no measurement exists. */
export const DRAG_SHAPES: DragShape[] = [
  { id: 'flat-plate', label: 'Flat plate, face-on', cd: 1.17, ref: 'Hoerner, Fluid-Dynamic Drag (1965), square plate' },
  { id: 'cube', label: 'Cube / folded bundle', cd: 1.05, ref: 'Hoerner 1965, cube face-on' },
  { id: 'cloth-open', label: 'Open cloth (porous, fluttering)', cd: 1.3, ref: 'Parachute canopy range 0.75–1.4 (Knacke 1992)' },
  { id: 'cylinder', label: 'Cylinder, cross-flow', cd: 1.0, ref: 'Re 1e4–2e5 plateau' },
  { id: 'sphere', label: 'Sphere', cd: 0.47, ref: 'Re 1e4–2e5 plateau' },
  { id: 'streamlined', label: 'Streamlined body', cd: 0.04, ref: 'Hoerner 1965' },
];

export function reynolds(speed: number, length: number, rho = AIR.rho, mu = AIR.mu) {
  return (rho * speed * length) / mu;
}

export function dragForce(speed: number, cd: number, area: number, rho = AIR.rho) {
  return 0.5 * rho * cd * area * speed * speed;
}

export function terminalVelocity(mass: number, cd: number, area: number, rho = AIR.rho, g = 9.81) {
  return Math.sqrt((2 * mass * g) / (rho * cd * area));
}

export interface AeroProfile {
  /** projected (frontal) area along ±x, ±y, ±z (m²) */
  areaX: number;
  areaY: number;
  areaZ: number;
  minArea: number;
  maxArea: number;
  wetted: number;
  size: Vec3;
  /** characteristic length for Re (m) */
  length: number;
  /** a coefficient guess from the bounding-box aspect ratio */
  cdGuess: number;
  cdGuessReason: string;
}

/** Frontal areas over a sphere of directions + a coefficient estimate from shape. */
export function aeroProfile(m: Mesh, samples = 120): AeroProfile {
  const b = bounds(m);
  const areaX = projectedArea(m, [1, 0, 0]), areaY = projectedArea(m, [0, 1, 0]), areaZ = projectedArea(m, [0, 0, 1]);
  let minArea = Infinity, maxArea = 0;
  const ga = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < samples; i++) {
    const y = 1 - (2 * (i + 0.5)) / samples, r = Math.sqrt(1 - y * y), th = ga * i;
    const a = projectedArea(m, [r * Math.cos(th), y, r * Math.sin(th)]);
    minArea = Math.min(minArea, a);
    maxArea = Math.max(maxArea, a);
  }
  const s = [...b.size].sort((p, q) => q - p);
  const [l0, l1, l2] = [s[0]!, s[1]!, s[2]!];
  let cdGuess = 1.05, reason = 'Bluff, roughly cubic body (Cd ≈ 1.05).';
  if (l2 < 0.2 * l1) { cdGuess = 1.17; reason = 'Thin, plate-like body (thickness < 20% of width): flat-plate Cd ≈ 1.17 face-on.'; }
  else if (l0 > 3 * l1) { cdGuess = 0.9; reason = 'Slender body (length > 3× width): cross-flow Cd ≈ 0.9 tumbling average.'; }
  else if (Math.abs(l0 - l2) < 0.15 * l0 && surfaceArea(m) < 1.15 * Math.PI * l0 * l0) { cdGuess = 0.47; reason = 'Near-spherical body: Cd ≈ 0.47.'; }
  return { areaX, areaY, areaZ, minArea, maxArea, wetted: surfaceArea(m), size: b.size, length: l0, cdGuess, cdGuessReason: reason };
}

export interface TrajectoryInput {
  speed: number;
  angle: number;
  height: number;
  mass: number;
  cd: number;
  area: number;
  rho?: number;
  /** wind (m/s): x along the throw, z lateral */
  wind?: { x: number; z: number };
  g?: number;
  dt?: number;
}

export interface Trajectory {
  t: number[];
  x: number[];
  y: number[];
  z: number[];
  range: number;
  lateral: number;
  apex: number;
  flightTime: number;
  impactSpeed: number;
  dragWork: number;
}

/** RK4 point-mass trajectory with quadratic drag relative to the air (wind). */
export function trajectory(p: TrajectoryInput): Trajectory {
  const g = p.g ?? 9.81, rho = p.rho ?? AIR.rho, dt = p.dt ?? 1e-3;
  const wx = p.wind?.x ?? 0, wz = p.wind?.z ?? 0;
  const k = (0.5 * rho * p.cd * p.area) / p.mass;
  // state: x y z vx vy vz
  let s = [0, p.height, 0, p.speed * Math.cos(p.angle), p.speed * Math.sin(p.angle), 0];
  const der = (y: number[]) => {
    const rx = y[3]! - wx, ry = y[4]!, rz = y[5]! - wz;
    const sp = Math.hypot(rx, ry, rz);
    return [y[3]!, y[4]!, y[5]!, -k * sp * rx, -g - k * sp * ry, -k * sp * rz];
  };
  const out: Trajectory = { t: [0], x: [0], y: [p.height], z: [0], range: NaN, lateral: NaN, apex: p.height, flightTime: NaN, impactSpeed: NaN, dragWork: 0 };
  let t = 0;
  const e0 = 0.5 * p.mass * (p.speed * p.speed) + p.mass * g * p.height;
  for (let i = 0; i < 200000; i++) {
    const k1 = der(s), k2 = der(s.map((v, j) => v + (dt / 2) * k1[j]!)), k3 = der(s.map((v, j) => v + (dt / 2) * k2[j]!)), k4 = der(s.map((v, j) => v + dt * k3[j]!));
    const n = s.map((v, j) => v + (dt / 6) * (k1[j]! + 2 * k2[j]! + 2 * k3[j]! + k4[j]!));
    t += dt;
    if (n[1]! < 0 && s[1]! >= 0 && i > 0) {
      const f = s[1]! / (s[1]! - n[1]!);
      const hit = s.map((v, j) => v + (n[j]! - v) * f);
      out.t.push(t - dt + f * dt); out.x.push(hit[0]!); out.y.push(0); out.z.push(hit[2]!);
      out.range = hit[0]!;
      out.lateral = hit[2]!;
      out.flightTime = t - dt + f * dt;
      out.impactSpeed = Math.hypot(hit[3]!, hit[4]!, hit[5]!);
      const e1 = 0.5 * p.mass * out.impactSpeed ** 2;
      out.dragWork = e0 - e1;
      return out;
    }
    s = n;
    out.apex = Math.max(out.apex, s[1]!);
    if (i % 5 === 0) { out.t.push(t); out.x.push(s[0]!); out.y.push(s[1]!); out.z.push(s[2]!); }
  }
  return out;
}

/**
 * Inviscid flow around a sphere of radius R (potential flow), free-stream U along +x.
 * Illustrative streamline field for the wind-tunnel view — forces come from the drag model, not from this.
 */
export function sphereFlow(px: number, py: number, pz: number, R: number, U = 1): Vec3 {
  const r2 = px * px + py * py + pz * pz;
  const r = Math.sqrt(r2);
  if (r < R) return [0, 0, 0];
  const R3 = R * R * R, r5 = r2 * r2 * r;
  // u = U [ x̂ + R³/2 (x̂/r³ − 3 x r⃗ / r⁵) ]
  const c = (U * R3) / 2;
  return [U + c * (1 / (r2 * r) - (3 * px * px) / r5), c * ((-3 * px * py) / r5), c * ((-3 * px * pz) / r5)];
}

/** Best launch angle for a given speed under drag (golden-section search). */
export function optimalAngle(base: Omit<TrajectoryInput, 'angle'>): { angle: number; range: number } {
  let a = 0.05, b = 1.4;
  const f = (x: number) => -trajectory({ ...base, angle: x, dt: 2e-3 }).range;
  const gr = (Math.sqrt(5) - 1) / 2;
  let c = b - gr * (b - a), d = a + gr * (b - a);
  for (let i = 0; i < 40; i++) {
    if (f(c) < f(d)) b = d; else a = c;
    c = b - gr * (b - a);
    d = a + gr * (b - a);
  }
  const angle = (a + b) / 2;
  return { angle, range: trajectory({ ...base, angle }).range };
}
