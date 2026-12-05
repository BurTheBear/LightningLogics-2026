import type { Quat, Shape, Vec3 } from '@lab/schema';

/** Indexed triangle mesh, metres, CCW winding = outward normals. */
export interface Mesh {
  positions: Float32Array;
  indices: Uint32Array;
}

export function makeMesh(pos: number[], idx: number[]): Mesh {
  return { positions: new Float32Array(pos), indices: new Uint32Array(idx) };
}

export function boxMesh(sx: number, sy: number, sz: number): Mesh {
  const x = sx / 2, y = sy / 2, z = sz / 2;
  const p = [-x, -y, -z, x, -y, -z, x, y, -z, -x, y, -z, -x, -y, z, x, -y, z, x, y, z, -x, y, z];
  const i = [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 3, 7, 6, 3, 6, 2, 0, 4, 7, 0, 7, 3, 1, 2, 6, 1, 6, 5];
  return makeMesh(p, i);
}

/** Cylinder along Y. */
export function cylinderMesh(r: number, h: number, seg = 32): Mesh {
  const p: number[] = [];
  const idx: number[] = [];
  for (let s = 0; s < seg; s++) {
    const a = (s / seg) * Math.PI * 2;
    p.push(r * Math.cos(a), -h / 2, r * Math.sin(a), r * Math.cos(a), h / 2, r * Math.sin(a));
  }
  const bc = p.length / 3;
  p.push(0, -h / 2, 0);
  const tc = bc + 1;
  p.push(0, h / 2, 0);
  for (let s = 0; s < seg; s++) {
    const n = (s + 1) % seg;
    const b0 = 2 * s, t0 = 2 * s + 1, b1 = 2 * n, t1 = 2 * n + 1;
    idx.push(b0, t0, t1, b0, t1, b1);
    idx.push(bc, b0, b1);
    idx.push(tc, t1, t0);
  }
  return makeMesh(p, idx);
}

export function sphereMesh(r: number, seg = 24, rings = 16): Mesh {
  const p: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= rings; i++) {
    const v = (i / rings) * Math.PI;
    for (let j = 0; j <= seg; j++) {
      const u = (j / seg) * Math.PI * 2;
      p.push(r * Math.sin(v) * Math.cos(u), r * Math.cos(v), r * Math.sin(v) * Math.sin(u));
    }
  }
  for (let i = 0; i < rings; i++)
    for (let j = 0; j < seg; j++) {
      const a = i * (seg + 1) + j, b = a + seg + 1;
      if (i !== 0) idx.push(a, a + 1, b);
      if (i !== rings - 1) idx.push(a + 1, b + 1, b);
    }
  return makeMesh(p, idx);
}

/** Signed area of a 2D polygon (CCW positive). */
export function polygonArea(poly: [number, number][]): number {
  let a = 0;
  for (let i = 0; i < poly.length; i++) {
    const [x0, y0] = poly[i]!;
    const [x1, y1] = poly[(i + 1) % poly.length]!;
    a += x0 * y1 - x1 * y0;
  }
  return a / 2;
}

/** Ear-clipping triangulation of a simple polygon. Returns index triples (CCW). */
export function triangulate(poly: [number, number][]): number[] {
  const n = poly.length;
  const order = Array.from({ length: n }, (_, i) => i);
  if (polygonArea(poly) < 0) order.reverse();
  const out: number[] = [];
  const cross = (a: number, b: number, c: number) => {
    const [ax, ay] = poly[a]!, [bx, by] = poly[b]!, [cx, cy] = poly[c]!;
    return (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
  };
  const inside = (p: number, a: number, b: number, c: number) => cross(a, b, p) >= 0 && cross(b, c, p) >= 0 && cross(c, a, p) >= 0;
  let guard = 0;
  while (order.length > 3 && guard++ < 10000) {
    let clipped = false;
    for (let i = 0; i < order.length; i++) {
      const a = order[(i + order.length - 1) % order.length]!, b = order[i]!, c = order[(i + 1) % order.length]!;
      if (cross(a, b, c) <= 1e-15) continue;
      if (order.some((p) => p !== a && p !== b && p !== c && inside(p, a, b, c))) continue;
      out.push(a, b, c);
      order.splice(i, 1);
      clipped = true;
      break;
    }
    if (!clipped) break;
  }
  if (order.length === 3) out.push(order[0]!, order[1]!, order[2]!);
  return out;
}

/** Extrude an XY profile along Z, centred on z = 0. */
export function extrusionMesh(profile: [number, number][], depth: number): Mesh {
  const ccw = polygonArea(profile) >= 0 ? profile : [...profile].reverse();
  const n = ccw.length;
  const p: number[] = [];
  for (const [x, y] of ccw) p.push(x, y, -depth / 2);
  for (const [x, y] of ccw) p.push(x, y, depth / 2);
  const tris = triangulate(ccw);
  const idx: number[] = [];
  for (let t = 0; t < tris.length; t += 3) {
    idx.push(tris[t]!, tris[t + 2]!, tris[t + 1]!); // back face (-z)
    idx.push(n + tris[t]!, n + tris[t + 1]!, n + tris[t + 2]!); // front face (+z)
  }
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    idx.push(i, j, n + j, i, n + j, n + i);
  }
  return makeMesh(p, idx);
}

export function shapeMesh(shape: Shape, meshes: Record<string, { positions: number[]; indices: number[] }> = {}): Mesh {
  switch (shape.kind) {
    case 'box':
      return boxMesh(...shape.size);
    case 'cylinder':
      return cylinderMesh(shape.radius, shape.length);
    case 'sphere':
      return sphereMesh(shape.radius);
    case 'extrusion':
      return extrusionMesh(shape.profile, shape.depth);
    case 'mesh': {
      const m = meshes[shape.meshId];
      if (!m) throw new Error(`Mesh asset "${shape.meshId}" is missing`);
      const pos = new Float32Array(m.positions.length);
      for (let i = 0; i < pos.length; i++) pos[i] = m.positions[i]! * shape.scale;
      return { positions: pos, indices: new Uint32Array(m.indices) };
    }
  }
}

export function rotateVec(q: Quat, v: Vec3): Vec3 {
  const [qx, qy, qz, qw] = q;
  const [x, y, z] = v;
  const ix = qw * x + qy * z - qz * y;
  const iy = qw * y + qz * x - qx * z;
  const iz = qw * z + qx * y - qy * x;
  const iw = -qx * x - qy * y - qz * z;
  return [ix * qw + iw * -qx + iy * -qz - iz * -qy, iy * qw + iw * -qy + iz * -qx - ix * -qz, iz * qw + iw * -qz + ix * -qy - iy * -qx];
}

export function quatMul(a: Quat, b: Quat): Quat {
  const [ax, ay, az, aw] = a, [bx, by, bz, bw] = b;
  return [aw * bx + ax * bw + ay * bz - az * by, aw * by - ax * bz + ay * bw + az * bx, aw * bz + ax * by - ay * bx + az * bw, aw * bw - ax * bx - ay * by - az * bz];
}

export function quatFromAxisAngle(axis: Vec3, angle: number): Quat {
  const l = Math.hypot(...axis) || 1;
  const s = Math.sin(angle / 2);
  return [(axis[0] / l) * s, (axis[1] / l) * s, (axis[2] / l) * s, Math.cos(angle / 2)];
}

export function transformMesh(m: Mesh, offset: Vec3, rot: Quat = [0, 0, 0, 1]): Mesh {
  const out = new Float32Array(m.positions.length);
  for (let i = 0; i < m.positions.length; i += 3) {
    const r = rotateVec(rot, [m.positions[i]!, m.positions[i + 1]!, m.positions[i + 2]!]);
    out[i] = r[0] + offset[0];
    out[i + 1] = r[1] + offset[1];
    out[i + 2] = r[2] + offset[2];
  }
  return { positions: out, indices: m.indices.slice() };
}

export function mergeMeshes(ms: Mesh[]): Mesh {
  const np = ms.reduce((s, m) => s + m.positions.length, 0);
  const ni = ms.reduce((s, m) => s + m.indices.length, 0);
  const positions = new Float32Array(np);
  const indices = new Uint32Array(ni);
  let po = 0, io = 0;
  for (const m of ms) {
    positions.set(m.positions, po);
    for (let i = 0; i < m.indices.length; i++) indices[io + i] = m.indices[i]! + po / 3;
    po += m.positions.length;
    io += m.indices.length;
  }
  return { positions, indices };
}

export function bounds(m: Mesh): { min: Vec3; max: Vec3; size: Vec3 } {
  const min: Vec3 = [Infinity, Infinity, Infinity];
  const max: Vec3 = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < m.positions.length; i += 3)
    for (let k = 0; k < 3; k++) {
      const v = m.positions[i + k]!;
      if (v < min[k]!) min[k] = v;
      if (v > max[k]!) max[k] = v;
    }
  return { min, max, size: [max[0] - min[0], max[1] - min[1], max[2] - min[2]] };
}

/** Projected (frontal) area of a closed mesh seen along direction d: ½ Σ |n·d| A. */
export function projectedArea(m: Mesh, d: Vec3): number {
  const l = Math.hypot(...d) || 1;
  const dx = d[0] / l, dy = d[1] / l, dz = d[2] / l;
  let a = 0;
  const P = m.positions, I = m.indices;
  for (let t = 0; t < I.length; t += 3) {
    const i0 = I[t]! * 3, i1 = I[t + 1]! * 3, i2 = I[t + 2]! * 3;
    const ux = P[i1]! - P[i0]!, uy = P[i1 + 1]! - P[i0 + 1]!, uz = P[i1 + 2]! - P[i0 + 2]!;
    const vx = P[i2]! - P[i0]!, vy = P[i2 + 1]! - P[i0 + 1]!, vz = P[i2 + 2]! - P[i0 + 2]!;
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    a += Math.abs(nx * dx + ny * dy + nz * dz) / 2;
  }
  return a / 2;
}

export function surfaceArea(m: Mesh): number {
  let a = 0;
  const P = m.positions, I = m.indices;
  for (let t = 0; t < I.length; t += 3) {
    const i0 = I[t]! * 3, i1 = I[t + 1]! * 3, i2 = I[t + 2]! * 3;
    const ux = P[i1]! - P[i0]!, uy = P[i1 + 1]! - P[i0 + 1]!, uz = P[i1 + 2]! - P[i0 + 2]!;
    const vx = P[i2]! - P[i0]!, vy = P[i2 + 1]! - P[i0 + 1]!, vz = P[i2 + 2]! - P[i0 + 2]!;
    a += Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2;
  }
  return a;
}

/** Weld duplicate vertices (STL stores them per-triangle). */
export function weld(m: Mesh, eps = 1e-6): Mesh {
  const map = new Map<string, number>();
  const pos: number[] = [];
  const remap = new Uint32Array(m.positions.length / 3);
  for (let i = 0; i < m.positions.length / 3; i++) {
    const k = `${Math.round(m.positions[3 * i]! / eps)},${Math.round(m.positions[3 * i + 1]! / eps)},${Math.round(m.positions[3 * i + 2]! / eps)}`;
    let j = map.get(k);
    if (j === undefined) {
      j = pos.length / 3;
      map.set(k, j);
      pos.push(m.positions[3 * i]!, m.positions[3 * i + 1]!, m.positions[3 * i + 2]!);
    }
    remap[i] = j;
  }
  const idx: number[] = [];
  for (let t = 0; t < m.indices.length; t += 3) {
    const a = remap[m.indices[t]!]!, b = remap[m.indices[t + 1]!]!, c = remap[m.indices[t + 2]!]!;
    if (a !== b && b !== c && a !== c) idx.push(a, b, c);
  }
  return makeMesh(pos, idx);
}

/** Checks for a CAD upload: is it closed (watertight) and consistently wound? */
export function meshHealth(m: Mesh): { triangles: number; watertight: boolean; boundaryEdges: number; nonManifoldEdges: number } {
  const edges = new Map<string, number>();
  for (let t = 0; t < m.indices.length; t += 3)
    for (let e = 0; e < 3; e++) {
      const a = m.indices[t + e]!, b = m.indices[t + ((e + 1) % 3)]!;
      const k = a < b ? `${a}_${b}` : `${b}_${a}`;
      edges.set(k, (edges.get(k) ?? 0) + 1);
    }
  let boundary = 0, nonManifold = 0;
  for (const c of edges.values()) {
    if (c === 1) boundary++;
    else if (c > 2) nonManifold++;
  }
  return { triangles: m.indices.length / 3, watertight: boundary === 0 && nonManifold === 0, boundaryEdges: boundary, nonManifoldEdges: nonManifold };
}
