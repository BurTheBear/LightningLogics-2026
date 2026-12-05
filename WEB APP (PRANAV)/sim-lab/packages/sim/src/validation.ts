import type { Body, Mechanism } from '@lab/schema';
import { Environment } from '@lab/schema';
import { simulate, type SimResult } from './engine';
import { cylinderMesh } from './mesh';
import { meshMassProps } from './massprops';

export interface ValidationResult {
  id: string;
  name: string;
  formula: string;
  expected: number;
  measured: number;
  unit: string;
  tolerance: number;
  error: number;
  pass: boolean;
  wallMs: number;
}

const anchorBody: Body = {
  id: 'anchor', name: 'Fixed anchor', kind: 'fixed', role: 'bracket', position: [0, 0, 0], rotation: [0, 0, 0, 1],
  parts: [{ id: 'anchor-p', name: 'anchor', role: 'bracket', shape: { kind: 'box', size: [0.01, 0.01, 0.01] }, material: 'steel', infill: 1, printed: false, offset: [0, 0, 0], rotation: [0, 0, 0, 1], collide: false }],
};

const env = (o: Partial<Environment>) => Environment.parse({ airDensity: 0, ...o });

function bodyPose(r: SimResult, bodyIndex: number, nb: number, frame: number) {
  const k = (frame * nb + bodyIndex) * 7;
  const p = r.trace!.poses;
  return [p[k]!, p[k + 1]!, p[k + 2]!];
}

function result(id: string, name: string, formula: string, expected: number, measured: number, unit: string, tolerance: number, wallMs: number): ValidationResult {
  const error = Math.abs(measured - expected) / Math.max(Math.abs(expected), 1e-12);
  return { id, name, formula, expected, measured, unit, tolerance, error, pass: error <= tolerance, wallMs };
}

/** Physical pendulum: T = 2π √(I / (m g L)). */
export function pendulumTest(): ValidationResult {
  const Lp = 0.5, r = 0.02, m = 0.5, th0 = (3 * Math.PI) / 180;
  const mech: Mechanism = {
    bodies: [anchorBody, { id: 'bob', name: 'Bob', kind: 'dynamic', role: 'custom', position: [Lp * Math.sin(th0), 1 - Lp * Math.cos(th0), 0], rotation: [0, 0, 0, 1], parts: [{ id: 'bob-p', name: 'bob', role: 'custom', shape: { kind: 'sphere', radius: r }, material: 'steel', infill: 1, printed: false, offset: [0, 0, 0], rotation: [0, 0, 0, 1], collide: false, massOverride: m }] }],
    joints: [{ id: 'pin', kind: 'revolute', a: 'anchor', b: 'bob', anchor: [0, 1, 0], axis: [0, 0, 1], pinDiameter: 0.005, pinMaterial: 'steel', damping: 0 }],
    elements: [], control: { initial: 'idle', states: [{ name: 'idle', actions: [], transitions: [] }] },
    env: env({ duration: 6 }), meshes: {}, roles: { pivotJoint: 'pin', armAngle0: 0 }, assumptions: [],
  };
  const res = simulate(mech, { stopWhenSettled: false, recordHz: 1000 });
  const a = res.trace!.channels.armAngle!;
  const tt = res.trace!.channels.t!;
  const mean = a.reduce((s, x) => s + x, 0) / a.length;
  const crossings: number[] = [];
  for (let i = 1; i < a.length; i++) if (a[i - 1]! - mean < 0 && a[i]! - mean >= 0) crossings.push(tt[i - 1]! + ((tt[i]! - tt[i - 1]!) * (mean - a[i - 1]!)) / (a[i]! - a[i - 1]!));
  const T = (crossings[crossings.length - 1]! - crossings[0]!) / (crossings.length - 1);
  const I = m * Lp * Lp + 0.4 * m * r * r;
  const expected = 2 * Math.PI * Math.sqrt(I / (m * 9.81 * Lp)) * (1 + th0 * th0 / 16);
  return result('pendulum', 'Pendulum period', 'T = 2π√(I / mgL)', expected, T, 's', 0.01, res.wallMs);
}

/** Undamped spring–mass: f = √(k/m) / 2π, plus energy conservation. */
export function springMassTest(): [ValidationResult, ValidationResult] {
  const k = 100, m = 1, rest = 0.2, x0 = 0.3;
  const mech: Mechanism = {
    bodies: [anchorBody, { id: 'mass', name: 'Mass', kind: 'dynamic', role: 'custom', position: [x0, 1, 0], rotation: [0, 0, 0, 1], parts: [{ id: 'mass-p', name: 'mass', role: 'custom', shape: { kind: 'box', size: [0.05, 0.05, 0.05] }, material: 'steel', infill: 1, printed: false, offset: [0, 0, 0], rotation: [0, 0, 0, 1], collide: false, massOverride: m }] }],
    joints: [],
    elements: [{ kind: 'spring', id: 's', label: 'spring', a: { body: 'anchor', point: [0, 1, 0] }, b: { body: 'mass', point: [0, 0, 0] }, k, rest, damping: 0, count: 1, tensionOnly: false, stiffenAt: 0 }],
    control: { initial: 'idle', states: [{ name: 'idle', actions: [], transitions: [] }] },
    env: env({ gravity: 0, duration: 4 }), meshes: {}, roles: {}, assumptions: [],
  };
  const res = simulate(mech, { stopWhenSettled: false, recordHz: 1000 });
  const tr = res.trace!;
  const xs: number[] = [];
  for (let f = 0; f < tr.frames; f++) xs.push(bodyPose(res, 1, 2, f)[0]! - (rest + 0));
  const tt = tr.channels.t!;
  const cr: number[] = [];
  for (let i = 1; i < xs.length; i++) if (xs[i - 1]! < 0 && xs[i]! >= 0) cr.push(tt[i - 1]! + ((tt[i]! - tt[i - 1]!) * -xs[i - 1]!) / (xs[i]! - xs[i - 1]!));
  const f = (cr.length - 1) / (cr[cr.length - 1]! - cr[0]!);
  const E0 = 0.5 * k * (x0 - rest) ** 2;
  const resid = tr.channels.residual!;
  let maxDrift = 0;
  for (const r of resid) maxDrift = Math.max(maxDrift, Math.abs(r));
  return [
    result('spring-mass', 'Spring–mass frequency', 'f = √(k/m) / 2π', Math.sqrt(k / m) / (2 * Math.PI), f, 'Hz', 0.01, res.wallMs),
    { ...result('energy', 'Energy conservation (4 s)', 'max |ΔE| / E₀ ≤ 2%', 0, maxDrift / E0, '', 0.02, res.wallMs), error: maxDrift / E0, pass: maxDrift / E0 <= 0.02 },
  ];
}

/** Geared DC motor spinning a flywheel: ω(τ) = 0.632 ω_ss, τ = I ω₀ / (G² τ_s η). */
export function motorSpinUpTest(): ValidationResult {
  const r = 0.05, h = 0.01, stall = 0.1, w0 = 100, G = 2;
  const I = meshMassProps(cylinderMesh(r, h), 7850).inertia[4];
  const mech: Mechanism = {
    bodies: [anchorBody, { id: 'wheel', name: 'Flywheel', kind: 'dynamic', role: 'flywheel', position: [0, 1, 0], rotation: [0, 0, 0, 1], parts: [{ id: 'wheel-p', name: 'disk', role: 'flywheel', shape: { kind: 'cylinder', radius: r, length: h }, material: 'steel', infill: 1, printed: false, offset: [0, 0, 0], rotation: [0, 0, 0, 1], collide: false }] }],
    joints: [{ id: 'axle', kind: 'revolute', a: 'anchor', b: 'wheel', anchor: [0, 1, 0], axis: [0, 1, 0], pinDiameter: 0.005, pinMaterial: 'steel', damping: 0 }],
    elements: [{ kind: 'motor', id: 'm', label: 'motor', joint: 'axle', stallTorque: stall, noLoadSpeed: w0, gearRatio: G, efficiency: 1, voltage: 6, resistance: 1, rotorInertia: 0 }],
    control: { initial: 'run', states: [{ name: 'run', actions: [{ type: 'motor', target: 'm', duty: 1 }], transitions: [] }] },
    env: env({ duration: 1.2, gravity: 0 }), meshes: {}, roles: { pivotJoint: 'axle', armAngle0: 0 }, assumptions: [],
  };
  const res = simulate(mech, { stopWhenSettled: false, recordHz: 1000 });
  const tau = (I * w0) / (G * G * stall);
  const om = res.trace!.channels.armOmega!;
  const tt = res.trace!.channels.t!;
  let i = 0;
  while (i < tt.length - 1 && tt[i]! < tau) i++;
  const measured = Math.abs(om[i]!);
  return result('motor', 'Motor spin-up', 'ω(τ) = ω₀/G · (1 − e⁻¹)', (w0 / G) * (1 - Math.exp(-1)), measured, 'rad/s', 0.02, res.wallMs);
}

function projectile(drag: boolean): { res: SimResult; mech: Mechanism } {
  const v = 5, th = Math.PI / 4, r = 0.05;
  const mech: Mechanism = {
    bodies: [{ id: 'ball', name: 'Ball', kind: 'dynamic', role: 'custom', position: [0, 1, 0], rotation: [0, 0, 0, 1], linvel: [v * Math.cos(th), v * Math.sin(th), 0], parts: [{ id: 'ball-p', name: 'ball', role: 'custom', shape: { kind: 'sphere', radius: r }, material: 'PLA', infill: 1, printed: false, offset: [0, 0, 0], rotation: [0, 0, 0, 1], collide: false, massOverride: 0.05 }], aero: drag ? { cd: 0.47, area: Math.PI * r * r } : undefined }],
    joints: [], elements: [], control: { initial: 'idle', states: [{ name: 'idle', actions: [], transitions: [] }] },
    env: env({ duration: 1.2, airDensity: drag ? 1.204 : 0 }), meshes: {}, roles: {}, assumptions: [],
  };
  return { res: simulate(mech, { stopWhenSettled: false, recordHz: 1000 }), mech };
}

function rangeAtLaunchHeight(res: SimResult) {
  const tr = res.trace!;
  let prev = bodyPose(res, 0, 1, 0);
  for (let f = 1; f < tr.frames; f++) {
    const p = bodyPose(res, 0, 1, f);
    if (prev[1]! >= 1 && p[1]! < 1 && f > 10) return prev[0]! + ((p[0]! - prev[0]!) * (prev[1]! - 1)) / (prev[1]! - p[1]!);
    prev = p;
  }
  return NaN;
}

/** Projectile range without drag (closed form) and with quadratic drag (RK4 reference). */
export function projectileTests(): [ValidationResult, ValidationResult] {
  const v = 5, th = Math.PI / 4, g = 9.81;
  const a = projectile(false);
  const vac = result('projectile', 'Projectile range (vacuum)', 'R = v² sin 2θ / g', (v * v * Math.sin(2 * th)) / g, rangeAtLaunchHeight(a.res), 'm', 0.005, a.res.wallMs);
  // RK4 reference with F = −½ ρ Cd A |v| v
  const k = (0.5 * 1.204 * 0.47 * Math.PI * 0.05 * 0.05) / 0.05;
  let s = [0, 0, v * Math.cos(th), v * Math.sin(th)];
  const der = (y: number[]) => {
    const sp = Math.hypot(y[2]!, y[3]!);
    return [y[2]!, y[3]!, -k * sp * y[2]!, -g - k * sp * y[3]!];
  };
  const h = 1e-4;
  let ref = NaN;
  for (let i = 0; i < 20000; i++) {
    const k1 = der(s), k2 = der(s.map((x, j) => x + (h / 2) * k1[j]!)), k3 = der(s.map((x, j) => x + (h / 2) * k2[j]!)), k4 = der(s.map((x, j) => x + h * k3[j]!));
    const n = s.map((x, j) => x + (h / 6) * (k1[j]! + 2 * k2[j]! + 2 * k3[j]! + k4[j]!));
    if (i > 10 && s[1]! >= 0 && n[1]! < 0) {
      ref = s[0]! + ((n[0]! - s[0]!) * s[1]!) / (s[1]! - n[1]!);
      break;
    }
    s = n;
  }
  const b = projectile(true);
  const dr = result('projectile-drag', 'Projectile range (quadratic drag)', 'RK4 of m·v̇ = mg − ½ρC_dA|v|v', ref, rangeAtLaunchHeight(b.res), 'm', 0.01, b.res.wallMs);
  return [vac, dr];
}

/** Coefficient of restitution: bounce height ratio = e². */
export function restitutionTest(): ValidationResult {
  const r = 0.02, h0 = 0.5;
  const mech: Mechanism = {
    bodies: [{ id: 'ball', name: 'Ball', kind: 'dynamic', role: 'payload', position: [0, h0 + r, 0], rotation: [0, 0, 0, 1], parts: [{ id: 'ball-p', name: 'ball', role: 'payload', shape: { kind: 'sphere', radius: r }, material: 'steel', infill: 1, printed: false, offset: [0, 0, 0], rotation: [0, 0, 0, 1], collide: true, massOverride: 0.1 }] }],
    joints: [], elements: [], control: { initial: 'idle', states: [{ name: 'idle', actions: [], transitions: [] }] },
    env: env({ duration: 1.2, groundRestitution: 0.6 }), meshes: {}, roles: {}, assumptions: [],
  };
  const res = simulate(mech, { stopWhenSettled: false, recordHz: 1000 });
  const tr = res.trace!;
  let bounced = false, apex = 0, prevY = h0 + r;
  for (let f = 1; f < tr.frames; f++) {
    const y = bodyPose(res, 0, 1, f)[1]!;
    if (!bounced && y > prevY && prevY < r + 0.01) bounced = true;
    if (bounced) apex = Math.max(apex, y);
    prevY = y;
  }
  const e = (0.6 + 0.4) / 2; // Rapier averages restitution coefficients
  return result('restitution', 'Bounce height (restitution)', 'h₁ / h₀ = e²', e * e, (apex - r) / h0, '', 0.08, res.wallMs);
}

export function runValidationSuite(): ValidationResult[] {
  return [pendulumTest(), ...springMassTest(), motorSpinUpTest(), ...projectileTests(), restitutionTest()];
}
