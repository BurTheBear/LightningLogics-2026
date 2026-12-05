import type { Vec3 } from '@lab/schema';
import type { Mesh } from './mesh';
import { surfaceArea } from './mesh';

export interface MassProps {
  /** m^3 (signed-tetrahedron volume of the closed solid). */
  volume: number;
  mass: number;
  com: Vec3;
  /** Inertia tensor about the centre of mass, row-major 3×3, kg·m². */
  inertia: [number, number, number, number, number, number, number, number, number];
}

/**
 * Exact volume, centre of mass and inertia of a closed triangle mesh of uniform density,
 * by summing signed tetrahedra (origin, a, b, c). Based on Tonon (2004) / Eberly.
 */
export function meshMassProps(m: Mesh, density: number): MassProps {
  const P = m.positions, I = m.indices;
  let vol = 0, cx = 0, cy = 0, cz = 0;
  // second moments ∫x², ∫y², ∫z², ∫xy, ∫yz, ∫zx (about origin)
  let xx = 0, yy = 0, zz = 0, xy = 0, yz = 0, zx = 0;
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t]! * 3, b = I[t + 1]! * 3, c = I[t + 2]! * 3;
    const x1 = P[a]!, y1 = P[a + 1]!, z1 = P[a + 2]!;
    const x2 = P[b]!, y2 = P[b + 1]!, z2 = P[b + 2]!;
    const x3 = P[c]!, y3 = P[c + 1]!, z3 = P[c + 2]!;
    const d = x1 * (y2 * z3 - y3 * z2) - y1 * (x2 * z3 - x3 * z2) + z1 * (x2 * y3 - x3 * y2); // 6 × signed volume
    vol += d / 6;
    cx += (d / 24) * (x1 + x2 + x3);
    cy += (d / 24) * (y1 + y2 + y3);
    cz += (d / 24) * (z1 + z2 + z3);
    const s2 = (u1: number, u2: number, u3: number) => u1 * u1 + u2 * u2 + u3 * u3 + u1 * u2 + u2 * u3 + u3 * u1;
    const p2 = (u1: number, u2: number, u3: number, v1: number, v2: number, v3: number) =>
      2 * (u1 * v1 + u2 * v2 + u3 * v3) + u1 * v2 + u2 * v1 + u1 * v3 + u3 * v1 + u2 * v3 + u3 * v2;
    xx += (d / 60) * s2(x1, x2, x3);
    yy += (d / 60) * s2(y1, y2, y3);
    zz += (d / 60) * s2(z1, z2, z3);
    xy += (d / 120) * p2(x1, x2, x3, y1, y2, y3);
    yz += (d / 120) * p2(y1, y2, y3, z1, z2, z3);
    zx += (d / 120) * p2(z1, z2, z3, x1, x2, x3);
  }
  if (vol < 0) {
    // inside-out mesh: flip everything
    vol = -vol; cx = -cx; cy = -cy; cz = -cz; xx = -xx; yy = -yy; zz = -zz; xy = -xy; yz = -yz; zx = -zx;
  }
  const mass = vol * density;
  const com: Vec3 = vol > 0 ? [cx / vol, cy / vol, cz / vol] : [0, 0, 0];
  // inertia about origin, then parallel-axis shift to COM
  const Ixx = density * (yy + zz) - mass * (com[1] ** 2 + com[2] ** 2);
  const Iyy = density * (xx + zz) - mass * (com[0] ** 2 + com[2] ** 2);
  const Izz = density * (xx + yy) - mass * (com[0] ** 2 + com[1] ** 2);
  const Ixy = -(density * xy - mass * com[0] * com[1]);
  const Iyz = -(density * yz - mass * com[1] * com[2]);
  const Izx = -(density * zx - mass * com[2] * com[0]);
  return { volume: vol, mass, com, inertia: [Ixx, Ixy, Izx, Ixy, Iyy, Iyz, Izx, Iyz, Izz] };
}

/**
 * Effective density of an FDM print: solid perimeters/skins (shell of thickness `wall`)
 * plus sparse infill inside. Returns the factor to multiply the solid density by.
 */
export function printedDensityFactor(m: Mesh, volume: number, infill: number, wall = 0.0012): number {
  if (volume <= 0) return infill;
  const shellVol = Math.min(volume, surfaceArea(m) * wall);
  return (shellVol + (volume - shellVol) * infill) / volume;
}

/** Combine mass properties of several parts (already in a common frame). */
export function combineMassProps(parts: MassProps[]): MassProps {
  const mass = parts.reduce((s, p) => s + p.mass, 0);
  const volume = parts.reduce((s, p) => s + p.volume, 0);
  const com: Vec3 = [0, 0, 0];
  if (mass > 0) for (const p of parts) for (let k = 0; k < 3; k++) com[k] = com[k]! + (p.com[k]! * p.mass) / mass;
  const I = [0, 0, 0, 0, 0, 0, 0, 0, 0] as MassProps['inertia'];
  for (const p of parts) {
    const d = [p.com[0] - com[0], p.com[1] - com[1], p.com[2] - com[2]];
    const d2 = d[0]! ** 2 + d[1]! ** 2 + d[2]! ** 2;
    for (let r = 0; r < 3; r++)
      for (let c = 0; c < 3; c++) I[r * 3 + c] = I[r * 3 + c]! + p.inertia[r * 3 + c]! + p.mass * ((r === c ? d2 : 0) - d[r]! * d[c]!);
  }
  return { volume, mass, com, inertia: I };
}

/** Rotate an inertia tensor: R I Rᵀ, R given as row-major 3×3. */
export function rotateInertia(I: MassProps['inertia'], R: number[]): MassProps['inertia'] {
  const out = [0, 0, 0, 0, 0, 0, 0, 0, 0] as MassProps['inertia'];
  for (let i = 0; i < 3; i++)
    for (let j = 0; j < 3; j++) {
      let s = 0;
      for (let k = 0; k < 3; k++) for (let l = 0; l < 3; l++) s += R[i * 3 + k]! * I[k * 3 + l]! * R[j * 3 + l]!;
      out[i * 3 + j] = s;
    }
  return out;
}

/** Eigenvalues of a symmetric 3×3 (principal moments), via Jacobi iterations. */
export function principalMoments(I: MassProps['inertia']): Vec3 {
  const a = [...I];
  for (let sweep = 0; sweep < 50; sweep++) {
    let off = 0;
    for (const [p, q] of [[0, 1], [0, 2], [1, 2]] as const) off += a[p * 3 + q]! ** 2;
    if (off < 1e-30) break;
    for (const [p, q] of [[0, 1], [0, 2], [1, 2]] as const) {
      const apq = a[p * 3 + q]!;
      if (Math.abs(apq) < 1e-30) continue;
      const theta = (a[q * 3 + q]! - a[p * 3 + p]!) / (2 * apq);
      const t = Math.sign(theta || 1) / (Math.abs(theta) + Math.sqrt(theta * theta + 1));
      const c = 1 / Math.sqrt(t * t + 1), s = t * c;
      for (let k = 0; k < 3; k++) {
        const akp = a[k * 3 + p]!, akq = a[k * 3 + q]!;
        a[k * 3 + p] = c * akp - s * akq;
        a[k * 3 + q] = s * akp + c * akq;
      }
      for (let k = 0; k < 3; k++) {
        const apk = a[p * 3 + k]!, aqk = a[q * 3 + k]!;
        a[p * 3 + k] = c * apk - s * aqk;
        a[q * 3 + k] = s * apk + c * aqk;
      }
    }
  }
  return [a[0]!, a[4]!, a[8]!];
}

/** Principal moments and the rotation (quaternion x,y,z,w) of the principal frame. */
export function principalFrame(I: MassProps['inertia']): { moments: Vec3; quat: [number, number, number, number] } {
  const a = [...I];
  const v = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  for (let sweep = 0; sweep < 60; sweep++) {
    let off = 0;
    for (const [p, q] of [[0, 1], [0, 2], [1, 2]] as const) off += a[p * 3 + q]! ** 2;
    if (off < 1e-30) break;
    for (const [p, q] of [[0, 1], [0, 2], [1, 2]] as const) {
      const apq = a[p * 3 + q]!;
      if (Math.abs(apq) < 1e-30) continue;
      const theta = (a[q * 3 + q]! - a[p * 3 + p]!) / (2 * apq);
      const t = Math.sign(theta || 1) / (Math.abs(theta) + Math.sqrt(theta * theta + 1));
      const c = 1 / Math.sqrt(t * t + 1), s = t * c;
      for (let k = 0; k < 3; k++) {
        const akp = a[k * 3 + p]!, akq = a[k * 3 + q]!;
        a[k * 3 + p] = c * akp - s * akq;
        a[k * 3 + q] = s * akp + c * akq;
      }
      for (let k = 0; k < 3; k++) {
        const apk = a[p * 3 + k]!, aqk = a[q * 3 + k]!;
        a[p * 3 + k] = c * apk - s * aqk;
        a[q * 3 + k] = s * apk + c * aqk;
      }
      for (let k = 0; k < 3; k++) {
        const vkp = v[k * 3 + p]!, vkq = v[k * 3 + q]!;
        v[k * 3 + p] = c * vkp - s * vkq;
        v[k * 3 + q] = s * vkp + c * vkq;
      }
    }
  }
  // ensure right-handed
  const det = v[0]! * (v[4]! * v[8]! - v[5]! * v[7]!) - v[1]! * (v[3]! * v[8]! - v[5]! * v[6]!) + v[2]! * (v[3]! * v[7]! - v[4]! * v[6]!);
  if (det < 0) for (let k = 0; k < 3; k++) v[k * 3 + 2] = -v[k * 3 + 2]!;
  // rotation matrix (columns = eigenvectors) → quaternion
  const m00 = v[0]!, m01 = v[1]!, m02 = v[2]!, m10 = v[3]!, m11 = v[4]!, m12 = v[5]!, m20 = v[6]!, m21 = v[7]!, m22 = v[8]!;
  const tr = m00 + m11 + m22;
  let q: [number, number, number, number];
  if (tr > 0) {
    const s = Math.sqrt(tr + 1) * 2;
    q = [(m21 - m12) / s, (m02 - m20) / s, (m10 - m01) / s, 0.25 * s];
  } else if (m00 > m11 && m00 > m22) {
    const s = Math.sqrt(1 + m00 - m11 - m22) * 2;
    q = [0.25 * s, (m01 + m10) / s, (m02 + m20) / s, (m21 - m12) / s];
  } else if (m11 > m22) {
    const s = Math.sqrt(1 + m11 - m00 - m22) * 2;
    q = [(m01 + m10) / s, 0.25 * s, (m12 + m21) / s, (m02 - m20) / s];
  } else {
    const s = Math.sqrt(1 + m22 - m00 - m11) * 2;
    q = [(m02 + m20) / s, (m12 + m21) / s, 0.25 * s, (m10 - m01) / s];
  }
  const l = Math.hypot(...q);
  return { moments: [Math.max(a[0]!, 1e-12), Math.max(a[4]!, 1e-12), Math.max(a[8]!, 1e-12)], quat: [q[0] / l, q[1] / l, q[2] / l, q[3] / l] };
}
