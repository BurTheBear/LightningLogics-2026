import { describe, expect, it } from 'vitest';
import { boxMesh, cylinderMesh, sphereMesh, extrusionMesh, transformMesh, quatFromAxisAngle, projectedArea, meshHealth } from '../src/mesh';
import { meshMassProps, principalMoments, printedDensityFactor, combineMassProps } from '../src/massprops';
import { parseSTL, writeSTL, write3MF, parse3MF, parseOBJ } from '../src/cadio';

const rel = (a: number, b: number) => Math.abs(a - b) / Math.abs(b);

describe('mass properties (signed tetrahedra)', () => {
  it('box: volume, COM, inertia match closed form', () => {
    const [a, b, c] = [0.3, 0.1, 0.05];
    const mp = meshMassProps(boxMesh(a, b, c), 1000);
    const m = a * b * c * 1000;
    expect(rel(mp.mass, m)).toBeLessThan(1e-6);
    expect(Math.hypot(...mp.com)).toBeLessThan(1e-9);
    expect(rel(mp.inertia[0], (m * (b * b + c * c)) / 12)).toBeLessThan(1e-6);
    expect(rel(mp.inertia[4], (m * (a * a + c * c)) / 12)).toBeLessThan(1e-6);
    expect(rel(mp.inertia[8], (m * (a * a + b * b)) / 12)).toBeLessThan(1e-6);
    expect(Math.abs(mp.inertia[1])).toBeLessThan(1e-12);
  });
  it('offset box: COM follows translation, inertia about COM unchanged', () => {
    const base = meshMassProps(boxMesh(0.2, 0.1, 0.1), 1240);
    const mp = meshMassProps(transformMesh(boxMesh(0.2, 0.1, 0.1), [1, 2, -3]), 1240);
    expect(mp.com[0]).toBeCloseTo(1, 9);
    expect(mp.com[1]).toBeCloseTo(2, 9);
    expect(mp.com[2]).toBeCloseTo(-3, 9);
    expect(rel(mp.inertia[0], base.inertia[0])).toBeLessThan(1e-4);
  });
  it('rotated box: principal moments are rotation invariant, products appear', () => {
    const q = quatFromAxisAngle([1, 1, 0], 0.7);
    const mp = meshMassProps(transformMesh(boxMesh(0.3, 0.1, 0.05), [0, 0, 0], q), 1000);
    const pm = principalMoments(mp.inertia).sort((x, y) => x - y);
    const ref = principalMoments(meshMassProps(boxMesh(0.3, 0.1, 0.05), 1000).inertia).sort((x, y) => x - y);
    pm.forEach((v, i) => expect(rel(v, ref[i]!)).toBeLessThan(1e-5));
    expect(Math.abs(mp.inertia[1])).toBeGreaterThan(1e-8);
  });
  it('cylinder and sphere converge to analytic values', () => {
    const r = 0.05, h = 0.2;
    const cyl = meshMassProps(cylinderMesh(r, h, 256), 1000);
    expect(rel(cyl.volume, Math.PI * r * r * h)).toBeLessThan(1e-3);
    expect(rel(cyl.inertia[4], 0.5 * cyl.mass * r * r)).toBeLessThan(2e-3);
    const sph = meshMassProps(sphereMesh(0.1, 128, 96), 1000);
    expect(rel(sph.volume, (4 / 3) * Math.PI * 1e-3)).toBeLessThan(2e-3);
    expect(rel(sph.inertia[0], 0.4 * sph.mass * 0.01)).toBeLessThan(5e-3);
  });
  it('extrusion of an L profile', () => {
    const L: [number, number][] = [[0, 0], [0.1, 0], [0.1, 0.02], [0.02, 0.02], [0.02, 0.08], [0, 0.08]];
    const mp = meshMassProps(extrusionMesh(L, 0.01), 1000);
    const area = 0.1 * 0.02 + 0.02 * 0.06;
    expect(rel(mp.volume, area * 0.01)).toBeLessThan(1e-6);
    expect(meshHealth(extrusionMesh(L, 0.01)).watertight).toBe(true);
  });
  it('infill scaling: shell is solid, interior sparse', () => {
    const m = boxMesh(0.1, 0.1, 0.1);
    const v = meshMassProps(m, 1).volume;
    const f = printedDensityFactor(m, v, 0.2, 0.001);
    expect(f).toBeGreaterThan(0.2);
    expect(f).toBeLessThan(0.3);
    expect(printedDensityFactor(m, v, 1)).toBeCloseTo(1, 9);
  });
  it('combining parts uses the parallel axis theorem', () => {
    const a = meshMassProps(transformMesh(boxMesh(0.1, 0.1, 0.1), [-0.5, 0, 0]), 1000);
    const b = meshMassProps(transformMesh(boxMesh(0.1, 0.1, 0.1), [0.5, 0, 0]), 1000);
    const c = combineMassProps([a, b]);
    expect(c.com[0]).toBeCloseTo(0, 9);
    expect(rel(c.inertia[4], 2 * (a.inertia[4] + a.mass * 0.25))).toBeLessThan(1e-6);
  });
  it('projected area of a box face-on and a sphere', () => {
    expect(rel(projectedArea(boxMesh(0.3, 0.2, 0.1), [1, 0, 0]), 0.02)).toBeLessThan(1e-6);
    expect(rel(projectedArea(sphereMesh(0.1, 96, 64), [0.3, 1, 0.2]), Math.PI * 0.01)).toBeLessThan(5e-3);
  });
});

describe('CAD I/O round trips', () => {
  it('binary STL write → parse preserves volume (mm ↔ m)', () => {
    const m = boxMesh(0.04, 0.02, 0.01);
    const back = parseSTL(writeSTL(m).buffer as ArrayBuffer);
    expect(meshHealth(back).watertight).toBe(true);
    expect(rel(meshMassProps(back, 1).volume * 1e-9, 0.04 * 0.02 * 0.01)).toBeLessThan(1e-5);
  });
  it('ASCII STL and OBJ', () => {
    const stl = `solid t\nfacet normal 0 0 1\nouter loop\nvertex 0 0 0\nvertex 1 0 0\nvertex 0 1 0\nendloop\nendfacet\nendsolid t`;
    expect(parseSTL(new TextEncoder().encode(stl).buffer as ArrayBuffer).indices.length).toBe(3);
    const obj = 'v 0 0 0\nv 1 0 0\nv 1 1 0\nv 0 1 0\nf 1 2 3 4\n';
    expect(parseOBJ(obj).indices.length).toBe(6);
  });
  it('3MF write → parse', async () => {
    const z = write3MF([{ name: 'arm', mesh: boxMesh(0.1, 0.01, 0.02) }]);
    const back = await parse3MF(z.buffer as ArrayBuffer);
    expect(rel(meshMassProps(back, 1).volume * 1e-9, 0.1 * 0.01 * 0.02)).toBeLessThan(1e-4);
  });
});
