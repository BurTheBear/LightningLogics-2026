import * as THREE from 'three';
import type { SimResult, Trace } from '@lab/sim';
import { shapeMesh } from '@lab/sim';
import type { MaterialName, Part, MeshData } from '@lab/schema';

export function frameAt(trace: Trace, t: number): { i: number; a: number } {
  const f = Math.max(0, Math.min(trace.frames - 1.0001, t / trace.dt));
  const i = Math.floor(f);
  return { i, a: f - i };
}

const _q1 = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();

export function bodyPoseAt(trace: Trace, bodyIndex: number, t: number, outPos: THREE.Vector3, outQuat: THREE.Quaternion) {
  const { i, a } = frameAt(trace, t);
  const nb = trace.bodyIds.length;
  const k0 = (i * nb + bodyIndex) * 7;
  const k1 = (Math.min(i + 1, trace.frames - 1) * nb + bodyIndex) * 7;
  const p = trace.poses;
  outPos.set(p[k0]! + (p[k1]! - p[k0]!) * a, p[k0 + 1]! + (p[k1 + 1]! - p[k0 + 1]!) * a, p[k0 + 2]! + (p[k1 + 2]! - p[k0 + 2]!) * a);
  _q1.set(p[k0 + 3]!, p[k0 + 4]!, p[k0 + 5]!, p[k0 + 6]!);
  _q2.set(p[k1 + 3]!, p[k1 + 4]!, p[k1 + 5]!, p[k1 + 6]!);
  outQuat.slerpQuaternions(_q1, _q2, a);
}

export function channelAt(trace: Trace, name: string, t: number): number {
  const c = trace.channels[name];
  if (!c || c.length === 0) return NaN;
  const { i, a } = frameAt(trace, t);
  return c[i]! + (c[Math.min(i + 1, c.length - 1)]! - c[i]!) * a;
}

export function elementAt(trace: Trace, ei: number, t: number): { a: THREE.Vector3; b: THREE.Vector3; load: number } {
  const { i } = frameAt(trace, t);
  const ne = trace.elementIds.length;
  const k = (i * ne + ei) * 7;
  const e = trace.elements;
  return { a: new THREE.Vector3(e[k], e[k + 1], e[k + 2]), b: new THREE.Vector3(e[k + 3], e[k + 4], e[k + 5]), load: e[k + 6]! };
}

export function duration(r: SimResult | undefined | null) {
  return r?.trace ? (r.trace.frames - 1) * r.trace.dt : 0;
}

/** Time the mechanism fires (latch release / cord cut / cam drop / clutch). */
export function fireTime(r: SimResult | undefined | null): number {
  const e = r?.events.find((x) => ['latch-release', 'cord-cut', 'cam-drop', 'piston-fire', 'latch-slip'].includes(x.kind));
  return e?.t ?? 0;
}

const geoCache = new Map<string, THREE.BufferGeometry>();
export function partGeometry(part: Part, meshes: Record<string, MeshData>): THREE.BufferGeometry {
  const key = JSON.stringify(part.shape);
  let g = geoCache.get(key);
  if (g) return g;
  const m = shapeMesh(part.shape, meshes);
  const base = new THREE.BufferGeometry();
  base.setAttribute('position', new THREE.BufferAttribute(m.positions, 3));
  base.setIndex(new THREE.BufferAttribute(m.indices, 1));
  // flat normals for prismatic parts, smooth normals for round / scanned geometry
  g = part.shape.kind === 'box' || part.shape.kind === 'extrusion' ? base.toNonIndexed() : base;
  g.computeVertexNormals();
  geoCache.set(key, g);
  return g;
}

export interface Look {
  color: string;
  metalness: number;
  roughness: number;
}

export function lookFor(part: Part): Look {
  const m: MaterialName = part.material;
  if (part.role === 'arm' || part.role === 'tray' || part.role === 'hook') return { color: '#ff6a2b', metalness: 0, roughness: 0.62 };
  if (part.role === 'payload') return { color: '#ece4d2', metalness: 0, roughness: 0.95 };
  switch (m) {
    case 'steel': return { color: '#c9ced6', metalness: 1, roughness: 0.32 };
    case 'aluminium': return { color: '#d8dce2', metalness: 1, roughness: 0.28 };
    case 'rubber': return { color: '#1c1e22', metalness: 0, roughness: 0.92 };
    case 'TPU': return { color: '#2b2d33', metalness: 0, roughness: 0.85 };
    case 'plywood': return { color: '#b98d5d', metalness: 0, roughness: 0.8 };
    case 'electronics': return part.id === 'battery' ? { color: '#2c5fa8', metalness: 0.2, roughness: 0.5 } : { color: '#1f6f4a', metalness: 0.3, roughness: 0.45 };
    case 'fabric': return { color: '#ece4d2', metalness: 0, roughness: 0.95 };
    case 'PETG': return { color: '#9aa4b1', metalness: 0, roughness: 0.4 };
    default: return { color: '#e6e2da', metalness: 0, roughness: 0.7 };
  }
}
