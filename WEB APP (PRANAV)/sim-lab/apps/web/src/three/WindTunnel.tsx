import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Environment, Lightformer, OrbitControls } from '@react-three/drei';
import { bounds, sphereFlow, type Mesh } from '@lab/sim';
import { FrameGovernor, isSimPaused, useViewportActive } from './Studio';

const N = 450;
const TRAIL = 6;

/**
 * Wind-tunnel visual: the part sits in a free stream along +x. Streaks are advected through
 * potential flow around the part's equivalent sphere (illustrative); drag numbers come from the drag model.
 */
function Streaks({ R, speed, extent }: { R: number; speed: number; extent: number }) {
  const geo = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * (TRAIL - 1) * 2 * 3), 3));
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(N * (TRAIL - 1) * 2 * 3), 3));
    return g;
  }, []);
  useEffect(() => () => { geo.dispose(); }, [geo]);
  const parts = useMemo(() => {
    const p = new Float32Array(N * 3 * TRAIL);
    const spawn = (i: number, xr = true) => {
      const x = xr ? -extent + Math.random() * 2 * extent : -extent;
      const y = (Math.random() * 2 - 1) * extent * 0.55, z = (Math.random() * 2 - 1) * extent * 0.55;
      for (let k = 0; k < TRAIL; k++) { p[(i * TRAIL + k) * 3] = x; p[(i * TRAIL + k) * 3 + 1] = y; p[(i * TRAIL + k) * 3 + 2] = z; }
    };
    for (let i = 0; i < N; i++) spawn(i);
    return { p, spawn };
  }, [extent]);
  const col = useMemo(() => new THREE.Color(), []);
  useFrame((_, dtRaw) => {
    if (document.hidden || isSimPaused()) return;
    const dt = Math.min(dtRaw, 0.033) * extent * 0.8 * Math.max(0.4, Math.min(2.5, speed / 4));
    const { p, spawn } = parts;
    const pos = geo.attributes.position!.array as Float32Array;
    const c = geo.attributes.color!.array as Float32Array;
    for (let i = 0; i < N; i++) {
      // shift history
      for (let k = TRAIL - 1; k > 0; k--) for (let j = 0; j < 3; j++) p[(i * TRAIL + k) * 3 + j] = p[(i * TRAIL + k - 1) * 3 + j]!;
      const o = i * TRAIL * 3;
      const v = sphereFlow(p[o]!, p[o + 1]!, p[o + 2]!, R, 1);
      p[o] = p[o]! + v[0] * dt; p[o + 1] = p[o + 1]! + v[1] * dt; p[o + 2] = p[o + 2]! + v[2] * dt;
      const sp = Math.hypot(v[0], v[1], v[2]);
      if (p[o]! > extent || sp === 0) spawn(i, false);
      // colour by local speed ratio: slow (stagnation) = electric blue, free stream = silver, fast (shoulders) = coral
      const s = Math.max(0, Math.min(1.5, sp));
      if (s < 1) col.setRGB(0.18 + 0.62 * s, 0.56 + 0.34 * s, 0.96); else col.setRGB(1.0 + (s - 1) * 0.9, 0.85 - (s - 1) * 0.8, 0.82 - (s - 1) * 1.1);
      for (let k = 0; k < TRAIL - 1; k++) {
        const a = (i * TRAIL + k) * 3, b = (i * TRAIL + k + 1) * 3, w = (i * (TRAIL - 1) + k) * 6;
        pos[w] = p[a]!; pos[w + 1] = p[a + 1]!; pos[w + 2] = p[a + 2]!;
        pos[w + 3] = p[b]!; pos[w + 4] = p[b + 1]!; pos[w + 5] = p[b + 2]!;
        const fade = 1 - k / TRAIL;
        c[w] = col.r * fade; c[w + 1] = col.g * fade; c[w + 2] = col.b * fade;
        c[w + 3] = col.r * fade * 0.8; c[w + 4] = col.g * fade * 0.8; c[w + 5] = col.b * fade * 0.8;
      }
    }
    geo.attributes.position!.needsUpdate = true;
    geo.attributes.color!.needsUpdate = true;
  });
  return (
    <lineSegments geometry={geo} frustumCulled={false}>
      <lineBasicMaterial vertexColors transparent opacity={0.82} toneMapped={false} />
    </lineSegments>
  );
}

function TunnelOrbitControls({ active }: { active: boolean }) {
  const invalidate = useThree((s) => s.invalidate);
  return (
    <OrbitControls
      makeDefault
      enabled={active}
      enableDamping
      onChange={() => {
        if (active && !document.hidden && !isSimPaused()) invalidate();
      }}
    />
  );
}

export function WindTunnel({ mesh, attitude, speed, dragN, label }: { mesh: Mesh; attitude: [number, number, number]; speed: number; dragN: number; label: string }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const active = useViewportActive(containerRef);
  const { geo, R, extent } = useMemo(() => {
    const b = bounds(mesh);
    const c = [0, 1, 2].map((k) => (b.min[k]! + b.max[k]!) / 2);
    const g = new THREE.BufferGeometry();
    const p = new Float32Array(mesh.positions.length);
    for (let i = 0; i < p.length; i += 3) { p[i] = mesh.positions[i]! - c[0]!; p[i + 1] = mesh.positions[i + 1]! - c[1]!; p[i + 2] = mesh.positions[i + 2]! - c[2]!; }
    g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    g.setIndex(new THREE.BufferAttribute(mesh.indices, 1));
    const ng = g.toNonIndexed();
    g.dispose();
    ng.computeVertexNormals();
    const R = Math.max(...b.size) / 2;
    return { geo: ng, R, extent: R * 4 };
  }, [mesh]);
  useEffect(() => () => { geo.dispose(); }, [geo]);
  const arrowDir = useMemo(() => new THREE.Vector3(1, 0, 0), []);
  const arrowOrigin = useMemo(() => new THREE.Vector3(R * 1.1, 0, 0), [R]);
  const arrow = useRef<THREE.ArrowHelper>(null);
  const L = Math.min(extent * 0.9, R * 0.6 + Math.log1p(dragN * 5) * R * 0.8);
  return (
    <div ref={containerRef} className="relative h-full w-full">
      <Canvas
        frameloop="demand"
        dpr={[1, 1.5]}
        camera={{ position: [extent * 0.55, extent * 0.4, extent * 1.05], fov: 40, near: extent / 200, far: extent * 20 }}
        gl={{ antialias: true, preserveDrawingBuffer: false, powerPreference: 'default' }}
        onCreated={({ gl }) => { gl.toneMapping = THREE.ACESFilmicToneMapping; }}
      >
        <color attach="background" args={['#080c10']} />
        <FrameGovernor active={active} />
        <Environment resolution={128} frames={1}>
          <Lightformer form="rect" intensity={3} position={[0, 5, -2]} scale={[10, 3, 1]} />
          <Lightformer form="rect" intensity={1.5} position={[-5, 1, 3]} rotation-y={Math.PI / 2} scale={[6, 2, 1]} color="#ffe2cf" />
        </Environment>
        <directionalLight position={[2, 3, 2]} intensity={1.25} />
        <mesh geometry={geo} rotation={attitude}>
          <meshStandardMaterial color="#e6e2da" roughness={0.55} metalness={0.05} />
        </mesh>
        <Streaks R={R} speed={speed} extent={extent} />
        <arrowHelper ref={arrow} args={[arrowDir, arrowOrigin, L, 0xfc734d, L * 0.2, L * 0.1]} key={L} />
        <gridHelper args={[extent * 2, 20, '#1f2d3c', '#131c26']} position={[0, -extent * 0.55, 0]} />
        <TunnelOrbitControls active={active} />
      </Canvas>
      <div className="pointer-events-none absolute bottom-7 right-3 rounded bg-panel/80 px-1.5 py-0.5 font-mono text-[10.5px] text-bad">drag {dragN.toFixed(dragN < 1 ? 3 : 2)} N</div>
      <div className="pointer-events-none absolute right-3 top-3 whitespace-nowrap text-[10.5px] text-mute">wind {speed.toFixed(1)} m/s → · {label}</div>
    </div>
  );
}
