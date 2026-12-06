import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { Line } from '@react-three/drei';
import type { SimResult } from '@lab/sim';
import type { MeshData, Part } from '@lab/schema';
import { bodyPoseAt, channelAt, elementAt, fireTime, lookFor, partGeometry } from './trace';
import { isSimPaused } from './Studio';
import { useLab } from '../lib/store';

export interface MechanismViewProps {
  result: SimResult;
  /** z offset for side-by-side lanes */
  lane?: number;
  /** time offset so several designs can be aligned at fire */
  align?: boolean;
  tint?: string;
  opacity?: number;
  showOverlays?: boolean;
  highlight?: string | null;
  meshes?: Record<string, MeshData>;
  /** Override the playback clock (e.g. Reality|Twin, exploded views). */
  timeOverride?: () => number;
  stressGlow?: boolean;
}

/** Time in this trace for a global playback time. */
export function localTime(result: SimResult, t: number, align: boolean) {
  return align ? t + fireTime(result) - 0.25 : t;
}

function PartMesh({ part, meshes, tint, opacity, glow, highlight }: { part: Part; meshes: Record<string, MeshData>; tint?: string; opacity: number; glow: number; highlight: boolean }) {
  const geo = useMemo(() => partGeometry(part, meshes), [part, meshes]);
  const quat = useMemo(() => new THREE.Quaternion(...part.rotation), [part.rotation]);
  const look = lookFor(part);
  const matRef = useRef<THREE.MeshStandardMaterial>(null);
  useFrame(({ clock }) => {
    if (!matRef.current || document.hidden || isSimPaused()) return;
    if (highlight) {
      matRef.current.emissive.set('#ff2030');
      matRef.current.emissiveIntensity = 1.2 + Math.sin(clock.elapsedTime * 6) * 0.8;
    } else if (glow > 0) {
      matRef.current.emissive.set('#ff3b2f');
      matRef.current.emissiveIntensity = glow * (0.8 + 0.3 * Math.sin(clock.elapsedTime * 3));
    } else matRef.current.emissiveIntensity = 0;
  });
  return (
    <mesh geometry={geo} position={part.offset} quaternion={quat} castShadow receiveShadow>
      <meshStandardMaterial ref={matRef} color={tint ?? look.color} metalness={look.metalness} roughness={look.roughness} transparent={opacity < 1} opacity={opacity} envMapIntensity={0.9} side={part.role === 'payload' ? THREE.DoubleSide : THREE.FrontSide} />
    </mesh>
  );
}

export function MechanismView({ result, lane = 0, align = false, tint, opacity = 1, showOverlays = true, highlight, meshes, timeOverride, stressGlow = true }: MechanismViewProps) {
  const trace = result.trace!;
  const groups = useRef<(THREE.Group | null)[]>([]);
  const overlays = useLab((s) => s.overlays);
  const storeMeshes = useLab((s) => s.meshes);
  const allMeshes = meshes ?? storeMeshes;
  const glowByPart = useMemo(() => {
    const m: Record<string, number> = {};
    for (const s of result.stresses) if (s.safetyFactor < 1.5) m[s.partId === 'pivot-pin' ? 'arm-hub' : s.partId] = Math.min(2.5, (1.5 - s.safetyFactor) * 2.2);
    return m;
  }, [result]);
  const hasCloth = !!trace.cloth;
  const payloadIndex = trace.bodyIds.indexOf('payload');
  const tmpP = useMemo(() => new THREE.Vector3(), []);
  const tmpQ = useMemo(() => new THREE.Quaternion(), []);
  const arrowDir = useMemo(() => new THREE.Vector3(0, -1, 0).normalize(), []);
  const arrowOrigin = useMemo(() => new THREE.Vector3(), []);

  // cloth geometry
  const cloth = useMemo(() => {
    if (!trace.cloth) return null;
    const g = new THREE.BufferGeometry();
    const n = trace.cloth.n * trace.cloth.n;
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    g.setIndex(new THREE.BufferAttribute(trace.cloth.tris, 1));
    const uv = new Float32Array(n * 2);
    for (let i = 0; i < trace.cloth.n; i++) for (let j = 0; j < trace.cloth.n; j++) { uv[2 * (i * trace.cloth.n + j)] = i / (trace.cloth.n - 1); uv[2 * (i * trace.cloth.n + j) + 1] = j / (trace.cloth.n - 1); }
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    return g;
  }, [trace]);
  const clothTex = useMemo(() => {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const x = c.getContext('2d')!;
    x.fillStyle = '#efe7d6';
    x.fillRect(0, 0, 128, 128);
    x.strokeStyle = '#d9ceb6';
    for (let i = 0; i < 128; i += 4) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i, 128); x.stroke(); }
    x.fillStyle = '#d3332c';
    for (const [u, v] of [[0, 0], [116, 0], [0, 116], [116, 116]]) x.fillRect(u!, v!, 12, 12);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }, []);
  useEffect(() => () => { cloth?.dispose(); }, [cloth]);
  useEffect(() => () => { clothTex.dispose(); }, [clothTex]);

  const springRefs = useRef<Record<number, { geometry: { setPositions: (p: number[]) => void }; material: THREE.Material & { color: THREE.Color; linewidth?: number } } | null>>({});
  const trailRef = useRef<{ geometry: { setPositions: (p: number[]) => void } } | null>(null);
  const trailPtsRef = useRef<number[]>([]);
  const lastTRef = useRef<number>(NaN);
  const stopArrow = useRef<THREE.ArrowHelper | null>(null);
  const stopIdx = trace.elementKinds.indexOf('stop');

  // Force pose/overlay refresh when trace or overlay toggles change
  useEffect(() => {
    lastTRef.current = NaN;
  }, [trace, align, showOverlays, overlays.springs, overlays.forces, overlays.trails]);

  const getT = () => {
    const t = timeOverride ? timeOverride() : useLab.getState().playback.t;
    return localTime(result, t, align);
  };

  useFrame(() => {
    if (document.hidden || isSimPaused()) return;
    const t = getT();
    if (t === lastTRef.current) return;
    lastTRef.current = t;

    trace.bodyIds.forEach((_, bi) => {
      const g = groups.current[bi];
      if (!g) return;
      bodyPoseAt(trace, bi, t, tmpP, tmpQ);
      g.position.copy(tmpP);
      g.quaternion.copy(tmpQ);
      if (hasCloth && bi === payloadIndex) g.visible = false;
    });
    if (cloth && trace.cloth) {
      const c = trace.cloth;
      const f = Math.max(0, Math.min(c.frames - 1.0001, t / c.dt - 1));
      const i = Math.floor(f), a = f - i;
      const n3 = c.n * c.n * 3;
      const pos = cloth.attributes.position!.array as Float32Array;
      for (let k = 0; k < n3; k++) pos[k] = c.positions[i * n3 + k]! + (c.positions[Math.min(i + 1, c.frames - 1) * n3 + k]! - c.positions[i * n3 + k]!) * a;
      cloth.attributes.position!.needsUpdate = true;
      cloth.computeVertexNormals();
      cloth.computeBoundingSphere();
    }
    if (showOverlays && overlays.springs) {
      trace.elementKinds.forEach((k, ei) => {
        if (k !== 'spring' && k !== 'cord' && k !== 'piston') return;
        const ref = springRefs.current[ei];
        if (!ref) return;
        const e = elementAt(trace, ei, t);
        ref.geometry.setPositions([e.a.x, e.a.y, e.a.z, e.b.x, e.b.y, e.b.z]);
        const tension = Math.min(1, Math.abs(e.load) / 60);
        ref.material.color.setRGB(1 + tension * 0.6, 0.5 + tension * 0.25, 0.3);
        ref.material.opacity = e.load === 0 ? 0.25 : 1;
      });
    }
    if (stopArrow.current && stopIdx >= 0) {
      const e = elementAt(trace, stopIdx, t);
      const on = showOverlays && overlays.forces && e.load > 1;
      stopArrow.current.visible = on;
      if (on) {
        stopArrow.current.position.copy(e.a);
        const L = Math.min(0.35, e.load / 1500);
        stopArrow.current.setLength(L, Math.min(0.05, L * 0.35), 0.025);
      }
    }
    if (trailRef.current && trace.channels.payX) {
      const pts = trailPtsRef.current;
      pts.length = 0;
      const steps = Math.min(trace.frames, Math.ceil(t / trace.dt));
      const start = Math.max(0, Math.floor(fireTime(result) / trace.dt));
      for (let i = start; i < steps; i += 2) pts.push(trace.channels.payX[i]!, trace.channels.payY![i]!, trace.channels.payZ![i]!);
      if (pts.length < 6) pts.push(0, -1, 0, 0, -1, 0);
      trailRef.current.geometry.setPositions(pts);
    }
  });

  const def = result.bodies;
  return (
    <group position={[0, 0, lane]}>
      {def.map((b, bi) => (
        <group key={b.id} ref={(el) => { groups.current[bi] = el; }}>
          {b.parts.map((p) => (
            <PartMesh key={p.id} part={p} meshes={allMeshes} tint={tint} opacity={opacity} glow={stressGlow && overlays.stress ? glowByPart[p.id] ?? 0 : 0} highlight={highlight === p.id} />
          ))}
        </group>
      ))}
      {cloth && (
        <mesh geometry={cloth} castShadow receiveShadow frustumCulled={false}>
          <meshStandardMaterial map={clothTex} color={tint ?? '#ffffff'} roughness={0.96} side={THREE.DoubleSide} transparent={opacity < 1} opacity={opacity} emissive={highlight === 'payload' ? '#ff2030' : '#000'} emissiveIntensity={highlight === 'payload' ? 0.8 : 0} />
        </mesh>
      )}
      {showOverlays && overlays.springs &&
        trace.elementKinds.map((k, ei) =>
          k === 'spring' || k === 'cord' || k === 'piston' ? (
            <Line key={ei} ref={(el) => { springRefs.current[ei] = el as unknown as (typeof springRefs.current)[number]; }} points={[[0, 0, 0], [0, 0.001, 0]]} color="#fc734d" lineWidth={k === 'piston' ? 6 : 3} transparent toneMapped={false} />
          ) : null,
        )}
      {showOverlays && stopIdx >= 0 && <arrowHelper ref={stopArrow} args={[arrowDir, arrowOrigin, 0.1, 0xff4d5e, 0.03, 0.02]} />}
      {showOverlays && overlays.trails && <Line ref={trailRef as never} points={[[0, -1, 0], [0, -1, 0]]} color={tint ?? '#ffb37a'} lineWidth={2} dashed={false} transparent opacity={0.85} toneMapped={false} />}
    </group>
  );
}

/** Current payload position (for the auto camera). */
export function payloadPosition(result: SimResult, t: number, out: THREE.Vector3) {
  const tr = result.trace!;
  return out.set(channelAt(tr, 'payX', t), channelAt(tr, 'payY', t), channelAt(tr, 'payZ', t));
}
