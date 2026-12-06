import type { Quat, Vec3 } from '@lab/schema';
import { rotateVec } from './mesh';

/**
 * Extended position-based dynamics (XPBD) cloth for the blanket payload.
 * N×N particles, stretch + shear + bend distance constraints, per-triangle aerodynamic
 * pressure with a depth-buffer shielding model (folded layers hidden behind the exposed
 * layer feel no air), ground plane with Coulomb friction.
 */
export class Cloth {
  readonly n: number;
  readonly count: number;
  x: Float64Array;
  v: Float64Array;
  private prev: Float64Array;
  private invMass: number;
  private cons: { i: number; j: number; rest: number; compliance: number }[] = [];
  readonly tris: Uint32Array;
  /** Folded layout in the bundle's local frame (used while attached). */
  readonly folded: Float64Array;
  attached = true;
  dragWork = 0;

  constructor(
    readonly size: number,
    readonly mass: number,
    n = 20,
    readonly cdNormal = 1.2,
    readonly thickness = 0.003,
    folds = 4,
  ) {
    this.n = n;
    this.count = n * n;
    this.x = new Float64Array(this.count * 3);
    this.v = new Float64Array(this.count * 3);
    this.prev = new Float64Array(this.count * 3);
    this.folded = new Float64Array(this.count * 3);
    this.invMass = this.count / mass;
    const h = size / (n - 1);
    const id = (i: number, j: number) => i * n + j;
    const add = (a: number, b: number, rest: number, compliance: number) => this.cons.push({ i: a, j: b, rest, compliance });
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) {
        if (j + 1 < n) add(id(i, j), id(i, j + 1), h, 1e-7);
        if (i + 1 < n) add(id(i, j), id(i + 1, j), h, 1e-7);
        if (i + 1 < n && j + 1 < n) {
          add(id(i, j), id(i + 1, j + 1), h * Math.SQRT2, 2e-6);
          add(id(i + 1, j), id(i, j + 1), h * Math.SQRT2, 2e-6);
        }
        if (j + 2 < n) add(id(i, j), id(i, j + 2), 2 * h, 5e-4);
        if (i + 2 < n) add(id(i, j), id(i + 2, j), 2 * h, 5e-4);
      }
    const tris: number[] = [];
    for (let i = 0; i + 1 < n; i++)
      for (let j = 0; j + 1 < n; j++) tris.push(id(i, j), id(i + 1, j), id(i + 1, j + 1), id(i, j), id(i + 1, j + 1), id(i, j + 1));
    this.tris = new Uint32Array(tris);
    // Accordion fold: each in-plane coordinate u ∈ [0, S] folds into [0, S/folds]; layer index stacks in local y.
    const panel = size / folds;
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) {
        const fu = (i * h) / panel, fv = (j * h) / panel;
        const pu = Math.min(Math.floor(fu), folds - 1), pv = Math.min(Math.floor(fv), folds - 1);
        const lu = pu % 2 === 0 ? fu - pu : 1 - (fu - pu);
        const lv = pv % 2 === 0 ? fv - pv : 1 - (fv - pv);
        const layer = pu * folds + (pu % 2 === 0 ? pv : folds - 1 - pv);
        const k = 3 * id(i, j);
        this.folded[k] = (lu - 0.5) * panel;
        this.folded[k + 1] = (layer - (folds * folds - 1) / 2) * thickness;
        this.folded[k + 2] = (lv - 0.5) * panel;
      }
  }

  /** Rigidly place the folded bundle at a pose (while carried by the arm). */
  setFromRigid(pos: Vec3, q: Quat, vel: Vec3, omega: Vec3) {
    for (let p = 0; p < this.count; p++) {
      const r = rotateVec(q, [this.folded[3 * p]!, this.folded[3 * p + 1]!, this.folded[3 * p + 2]!]);
      this.x[3 * p] = pos[0] + r[0];
      this.x[3 * p + 1] = pos[1] + r[1];
      this.x[3 * p + 2] = pos[2] + r[2];
      this.v[3 * p] = vel[0] + omega[1] * r[2] - omega[2] * r[1];
      this.v[3 * p + 1] = vel[1] + omega[2] * r[0] - omega[0] * r[2];
      this.v[3 * p + 2] = vel[2] + omega[0] * r[1] - omega[1] * r[0];
    }
  }

  step(dt: number, gravity: number, rho: number, wind: Vec3, groundFriction: number, iterations = 2) {
    const { x, v, prev, count } = this;
    const pm = 1 / this.invMass;
    // aerodynamic pressure with shielding
    const f = new Float64Array(count * 3);
    if (rho > 0) this.aero(f, rho, wind);
    let dragPower = 0;
    for (let p = 0; p < count; p++) {
      const k = 3 * p;
      dragPower += f[k]! * v[k]! + f[k + 1]! * v[k + 1]! + f[k + 2]! * v[k + 2]!;
      v[k] = v[k]! + dt * f[k]! * this.invMass;
      v[k + 1] = v[k + 1]! + dt * (f[k + 1]! * this.invMass - gravity);
      v[k + 2] = v[k + 2]! + dt * f[k + 2]! * this.invMass;
      prev[k] = x[k]!;
      prev[k + 1] = x[k + 1]!;
      prev[k + 2] = x[k + 2]!;
      x[k] = x[k]! + dt * v[k]!;
      x[k + 1] = x[k + 1]! + dt * v[k + 1]!;
      x[k + 2] = x[k + 2]! + dt * v[k + 2]!;
    }
    this.dragWork += -dragPower * dt;
    void pm;
    const lambdas = new Float64Array(this.cons.length);
    for (let it = 0; it < iterations; it++) {
      for (let c = 0; c < this.cons.length; c++) {
        const con = this.cons[c]!;
        const a = 3 * con.i, b = 3 * con.j;
        const dx = x[a]! - x[b]!, dy = x[a + 1]! - x[b + 1]!, dz = x[a + 2]! - x[b + 2]!;
        const len = Math.hypot(dx, dy, dz);
        if (len < 1e-12) continue;
        const C = len - con.rest;
        const alpha = con.compliance / (dt * dt);
        const dl = (-C - alpha * lambdas[c]!) / (2 * this.invMass + alpha);
        lambdas[c] = lambdas[c]! + dl;
        const s = (dl * this.invMass) / len;
        x[a] = x[a]! + s * dx; x[a + 1] = x[a + 1]! + s * dy; x[a + 2] = x[a + 2]! + s * dz;
        x[b] = x[b]! - s * dx; x[b + 1] = x[b + 1]! - s * dy; x[b + 2] = x[b + 2]! - s * dz;
      }
    }
    // ground contact + friction
    const floor = this.thickness / 2;
    for (let p = 0; p < count; p++) {
      const k = 3 * p;
      if (x[k + 1]! < floor) {
        const pen = floor - x[k + 1]!;
        x[k + 1] = floor;
        const tx = x[k]! - prev[k]!, tz = x[k + 2]! - prev[k + 2]!;
        const tl = Math.hypot(tx, tz);
        const maxSlide = groundFriction * pen;
        if (tl > 0) {
          const keep = tl <= maxSlide ? 0 : (tl - maxSlide) / tl;
          x[k] = prev[k]! + tx * keep;
          x[k + 2] = prev[k + 2]! + tz * keep;
        }
      }
      v[k] = (x[k]! - prev[k]!) / dt;
      v[k + 1] = (x[k + 1]! - prev[k + 1]!) / dt;
      v[k + 2] = (x[k + 2]! - prev[k + 2]!) / dt;
    }
  }

  private aero(f: Float64Array, rho: number, wind: Vec3) {
    const { x, v, tris } = this;
    // mean relative airflow defines the shielding view direction
    let mx = 0, my = 0, mz = 0;
    for (let p = 0; p < this.count; p++) {
      mx += v[3 * p]! - wind[0];
      my += v[3 * p + 1]! - wind[1];
      mz += v[3 * p + 2]! - wind[2];
    }
    const ml = Math.hypot(mx, my, mz);
    if (ml / this.count < 1e-3) return;
    const dx = mx / ml, dy = my / ml, dz = mz / ml;
    // build an orthonormal basis (e1, e2) perpendicular to the flow
    let e1x = -dz, e1y = 0, e1z = dx;
    if (Math.hypot(e1x, e1y, e1z) < 1e-3) { e1x = 0; e1y = dz; e1z = -dy; }
    const l1 = Math.hypot(e1x, e1y, e1z);
    e1x /= l1; e1y /= l1; e1z /= l1;
    const e2x = dy * e1z - dz * e1y, e2y = dz * e1x - dx * e1z, e2z = dx * e1y - dy * e1x;
    const cell = this.size / (this.n - 1) * 0.9;
    const nt = tris.length / 3;
    const depth = new Map<number, number>();
    const keyOf = new Int32Array(nt);
    const dOf = new Float64Array(nt);
    for (let t = 0; t < nt; t++) {
      const a = 3 * tris[3 * t]!, b = 3 * tris[3 * t + 1]!, c = 3 * tris[3 * t + 2]!;
      const cx = (x[a]! + x[b]! + x[c]!) / 3, cy = (x[a + 1]! + x[b + 1]! + x[c + 1]!) / 3, cz = (x[a + 2]! + x[b + 2]! + x[c + 2]!) / 3;
      const u = Math.floor((cx * e1x + cy * e1y + cz * e1z) / cell), w = Math.floor((cx * e2x + cy * e2y + cz * e2z) / cell);
      const key = (u + 4096) * 8192 + (w + 4096);
      const dd = cx * dx + cy * dy + cz * dz; // larger = further downstream… front faces the flow → largest along motion
      keyOf[t] = key;
      dOf[t] = dd;
      const cur = depth.get(key);
      if (cur === undefined || dd > cur) depth.set(key, dd);
    }
    for (let t = 0; t < nt; t++) {
      if (dOf[t]! < depth.get(keyOf[t]!)! - this.thickness * 1.5) continue; // shielded
      const ia = tris[3 * t]!, ib = tris[3 * t + 1]!, ic = tris[3 * t + 2]!;
      const a = 3 * ia, b = 3 * ib, c = 3 * ic;
      const ux = x[b]! - x[a]!, uy = x[b + 1]! - x[a + 1]!, uz = x[b + 2]! - x[a + 2]!;
      const wx = x[c]! - x[a]!, wy = x[c + 1]! - x[a + 1]!, wz = x[c + 2]! - x[a + 2]!;
      let nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
      const nl = Math.hypot(nx, ny, nz);
      if (nl < 1e-14) continue;
      const area = nl / 2;
      nx /= nl; ny /= nl; nz /= nl;
      const vx = (v[a]! + v[b]! + v[c]!) / 3 - wind[0], vy = (v[a + 1]! + v[b + 1]! + v[c + 1]!) / 3 - wind[1], vz = (v[a + 2]! + v[b + 2]! + v[c + 2]!) / 3 - wind[2];
      const vn = vx * nx + vy * ny + vz * nz;
      // pressure drag along the normal + small skin friction along the surface
      const fn = -0.5 * rho * this.cdNormal * area * vn * Math.abs(vn);
      const vtx = vx - vn * nx, vty = vy - vn * ny, vtz = vz - vn * nz;
      const vt = Math.hypot(vtx, vty, vtz);
      const ft = -0.5 * rho * 0.02 * area * vt;
      const fx = (fn * nx + ft * vtx) / 3, fy = (fn * ny + ft * vty) / 3, fz = (fn * nz + ft * vtz) / 3;
      for (const k of [a, b, c]) {
        f[k] = f[k]! + fx;
        f[k + 1] = f[k + 1]! + fy;
        f[k + 2] = f[k + 2]! + fz;
      }
    }
  }

  centroid(): Vec3 {
    let sx = 0, sy = 0, sz = 0;
    for (let p = 0; p < this.count; p++) {
      sx += this.x[3 * p]!;
      sy += this.x[3 * p + 1]!;
      sz += this.x[3 * p + 2]!;
    }
    return [sx / this.count, sy / this.count, sz / this.count];
  }

  maxSpeed(): number {
    let m = 0;
    for (let p = 0; p < this.count; p++) m = Math.max(m, Math.hypot(this.v[3 * p]!, this.v[3 * p + 1]!, this.v[3 * p + 2]!));
    return m;
  }

  minY(): number {
    let m = Infinity;
    for (let p = 0; p < this.count; p++) m = Math.min(m, this.x[3 * p + 1]!);
    return m;
  }

  kinetic(): number {
    let e = 0;
    for (let p = 0; p < this.count; p++) e += this.v[3 * p]! ** 2 + this.v[3 * p + 1]! ** 2 + this.v[3 * p + 2]! ** 2;
    return (0.5 * e) / this.invMass;
  }

  /** Fraction of the unfolded blanket area actually covering the floor (rasterised at 1 cm). */
  coverage(): number {
    const cell = 0.01;
    const seen = new Set<number>();
    const { x, tris } = this;
    for (let t = 0; t < tris.length; t += 3) {
      const a = 3 * tris[t]!, b = 3 * tris[t + 1]!, c = 3 * tris[t + 2]!;
      const ax = x[a]!, az = x[a + 2]!, bx = x[b]!, bz = x[b + 2]!, cx = x[c]!, cz = x[c + 2]!;
      const minx = Math.floor(Math.min(ax, bx, cx) / cell), maxx = Math.floor(Math.max(ax, bx, cx) / cell);
      const minz = Math.floor(Math.min(az, bz, cz) / cell), maxz = Math.floor(Math.max(az, bz, cz) / cell);
      const den = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
      if (Math.abs(den) < 1e-14) continue;
      for (let i = minx; i <= maxx; i++)
        for (let j = minz; j <= maxz; j++) {
          const px = (i + 0.5) * cell, pz = (j + 0.5) * cell;
          const l1 = ((bz - cz) * (px - cx) + (cx - bx) * (pz - cz)) / den;
          const l2 = ((cz - az) * (px - cx) + (ax - cx) * (pz - cz)) / den;
          if (l1 >= 0 && l2 >= 0 && l1 + l2 <= 1) seen.add((i + 100000) * 200000 + (j + 100000));
        }
    }
    return Math.min(1, (seen.size * cell * cell) / (this.size * this.size));
  }
}
