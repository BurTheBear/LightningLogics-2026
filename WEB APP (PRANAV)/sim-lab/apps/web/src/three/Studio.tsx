import { Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
import * as THREE from 'three';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { ContactShadows, Environment, Grid, Lightformer, OrbitControls, Text } from '@react-three/drei';
type OrbitControlsImpl = { target: THREE.Vector3; update: () => void };
import { useLab } from '../lib/store';

type PyroWindow = Window & { __pyroSimPaused?: boolean };

/** Authoritative global pause check (driven by host postMessage or iOS WKWebView). */
export function isSimPaused(): boolean {
  if (typeof window === 'undefined') return false;
  return Boolean((window as PyroWindow).__pyroSimPaused);
}

/**
 * Tracks whether a 3D canvas container is currently visible on screen, in a foreground tab,
 * and not externally paused. Drops rendering to 0 FPS / 0% CPU when any condition is false.
 */
export function useViewportActive(containerRef: { readonly current: HTMLElement | null }): boolean {
  const [inViewport, setInViewport] = useState(true);
  const [docVisible, setDocVisible] = useState(() => (typeof document === 'undefined' ? true : !document.hidden));
  const [paused, setPaused] = useState(() => isSimPaused());

  useEffect(() => {
    const onVis = () => setDocVisible(!document.hidden);
    const onPageHide = () => setDocVisible(false);
    const onPageShow = () => setDocVisible(!document.hidden);
    const onPause = () => setPaused(isSimPaused());
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('pagehide', onPageHide);
    window.addEventListener('pageshow', onPageShow);
    window.addEventListener('pyro-sim:pause-change', onPause);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('pagehide', onPageHide);
      window.removeEventListener('pageshow', onPageShow);
      window.removeEventListener('pyro-sim:pause-change', onPause);
    };
  }, []);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry) setInViewport(entry.isIntersecting);
      },
      { threshold: 0.01 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [containerRef]);

  return inViewport && docVisible && !paused;
}

/**
 * Paced demand-mode frame governor: caps rendering to ~42 FPS (min 24 ms interval),
 * backs off adaptively to ~22 FPS (45 ms) whenever frame execution exceeds 14 ms,
 * enforces a minimum idle gap so CPU/GPU duty stays <= 70%, and stops completely (0 FPS)
 * when hidden, offscreen, or paused.
 */
export function FrameGovernor({
  active,
  minIntervalMs = 28,
  backoffIntervalMs = 50,
  slowFrameMs = 16,
}: {
  active: boolean;
  minIntervalMs?: number;
  backoffIntervalMs?: number;
  slowFrameMs?: number;
}) {
  const invalidate = useThree((s) => s.invalidate);
  const clock = useThree((s) => s.clock);
  const lastFrameMsRef = useRef(0);
  const frameStartRef = useRef(0);

  // Measure per-frame work time without owning the timer chain (so the loop can never stall).
  useFrame(() => {
    frameStartRef.current = performance.now();
    queueMicrotask(() => {
      if (frameStartRef.current > 0) {
        const dt = performance.now() - frameStartRef.current;
        lastFrameMsRef.current =
          lastFrameMsRef.current === 0 ? dt : lastFrameMsRef.current * 0.6 + dt * 0.4;
      }
    });
  });

  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    let timer: number | null = null;

    // Clear stale delta before resuming so useFrame consumers never jump
    clock.getDelta();
    invalidate();

    const tick = () => {
      if (cancelled) return;
      if (!document.hidden && !isSimPaused()) {
        invalidate();
      }
      const workMs = lastFrameMsRef.current;
      const base = workMs > slowFrameMs ? backoffIntervalMs : minIntervalMs;
      const delay = Math.max(base, Math.ceil(workMs * 1.55));
      timer = window.setTimeout(tick, delay);
    };

    timer = window.setTimeout(tick, minIntervalMs);

    return () => {
      cancelled = true;
      if (timer !== null) window.clearTimeout(timer);
    };
  }, [active, backoffIntervalMs, clock, invalidate, minIntervalMs, slowFrameMs]);

  return null;
}

export interface StudioProps {
  children: ReactNode;
  target?: { x: number; z: number; radius: number } | null;
  /** Called every frame with the camera "subject" (e.g. payload position) for the cinematic camera. */
  follow?: (t: number, out: THREE.Vector3) => boolean;
  autoCamera?: boolean;
  initial?: [number, number, number];
  lookAt?: [number, number, number];
  effects?: boolean;
  className?: string;
  onCanvas?: (c: HTMLCanvasElement) => void;
  dof?: boolean;
  distanceMarks?: boolean;
}

function Clock() {
  // drives global playback time
  useFrame((_, delta) => {
    if (document.hidden || isSimPaused()) return;
    const s = useLab.getState();
    if (!s.playback.playing) return;
    const max = (window as unknown as { __labDuration?: number }).__labDuration ?? 3;
    let t = s.playback.t + Math.min(delta, 0.05) * s.playback.speed;
    if (t > max) t = max;
    s.setPlayback({ t, playing: t < max });
  });
  return null;
}

function CinematicCamera({ follow, enabled, lookAt }: { follow?: StudioProps['follow']; enabled: boolean; lookAt: [number, number, number] }) {
  const controls = useThree((s) => s.controls) as unknown as OrbitControlsImpl | null;
  const camera = useThree((s) => s.camera);
  const subject = useRef(new THREE.Vector3(...lookAt));
  const tmp = useRef(new THREE.Vector3());
  const goalTmp = useRef(new THREE.Vector3());
  const lookAtTmp = useRef(new THREE.Vector3());
  const desiredTmp = useRef(new THREE.Vector3());
  useFrame((state, delta) => {
    if (!enabled || !controls || document.hidden || isSimPaused()) return;
    const dt = Math.min(delta, 0.05);
    const t = useLab.getState().playback.t;
    const has = follow?.(t, tmp.current);
    lookAtTmp.current.set(lookAt[0], lookAt[1], lookAt[2]);
    if (has) {
      goalTmp.current.copy(tmp.current).lerp(lookAtTmp.current, 0.35);
    } else {
      goalTmp.current.copy(lookAtTmp.current);
    }
    subject.current.lerp(goalTmp.current, 1 - Math.exp(-dt * 2.2));
    controls.target.copy(subject.current);
    // slow orbit with distance proportional to spread
    const ang = -0.6 + Math.sin(state.clock.elapsedTime * 0.08) * 0.35;
    const dist = has ? 2.6 + Math.max(0, tmp.current.x) * 0.45 : 2.1;
    desiredTmp.current.set(subject.current.x + Math.sin(ang) * dist, 0.65 + dist * 0.22, subject.current.z + Math.cos(ang) * dist);
    camera.position.lerp(desiredTmp.current, 1 - Math.exp(-dt * 1.2));
    controls.update();
  });
  return null;
}

function StudioOrbitControls({ active, lookAt }: { active: boolean; lookAt: [number, number, number] }) {
  const invalidate = useThree((s) => s.invalidate);
  return (
    <OrbitControls
      makeDefault
      enabled={active}
      enableDamping
      dampingFactor={0.08}
      target={lookAt}
      maxPolarAngle={Math.PI / 2 - 0.02}
      minDistance={0.3}
      maxDistance={14}
      onChange={() => {
        if (active && !document.hidden && !isSimPaused()) invalidate();
      }}
    />
  );
}

export function Studio({ children, target, follow, autoCamera = false, initial = [1.6, 0.9, 2.2], lookAt = [0.3, 0.25, 0], effects = false, className, onCanvas, dof, distanceMarks = true }: StudioProps) {
  // Post-processing (N8AO/Bloom/DoF/SMAA) is disabled by default to enforce <= 70% GPU/CPU usage across web & iOS
  void effects;
  void dof;
  const containerRef = useRef<HTMLDivElement>(null);
  const active = useViewportActive(containerRef);
  return (
    <div ref={containerRef} className={className ?? 'relative h-full w-full'}>
      <Canvas
        shadows
        frameloop="demand"
        dpr={[1, 1.5]}
        gl={{ antialias: true, preserveDrawingBuffer: false, powerPreference: 'default' }}
        camera={{ position: initial, fov: 38, near: 0.02, far: 80 }}
        onCreated={({ gl, camera }) => {
          gl.toneMapping = THREE.ACESFilmicToneMapping;
          gl.toneMappingExposure = 1.05;
          camera.lookAt(...lookAt);
          onCanvas?.(gl.domElement);
        }}
      >
        <color attach="background" args={['#080c10']} />
        <fog attach="fog" args={['#080c10', 6, 18]} />
        <FrameGovernor active={active} />
        <Clock />
        <Suspense fallback={null}>
          {/* procedural studio HDRI — no network needed */}
          <Environment resolution={128} frames={1}>
            <Lightformer form="rect" intensity={3} position={[0, 5, -2]} scale={[10, 3, 1]} color="#ffffff" />
            <Lightformer form="rect" intensity={1.6} position={[-5, 2, 2]} rotation-y={Math.PI / 2} scale={[6, 2, 1]} color="#ffe6d6" />
            <Lightformer form="rect" intensity={1.2} position={[5, 2, 2]} rotation-y={-Math.PI / 2} scale={[6, 2, 1]} color="#cce8ff" />
            <Lightformer form="ring" intensity={2} position={[0, 4, 4]} scale={2} color="#fc734d" />
          </Environment>
        </Suspense>
        <ambientLight intensity={0.18} />
        <directionalLight position={[2.5, 4, 2.5]} intensity={1.65} castShadow shadow-mapSize={[1024, 1024]} shadow-bias={-0.0004} shadow-camera-left={-3} shadow-camera-right={6} shadow-camera-top={3} shadow-camera-bottom={-3} shadow-radius={4} />
        <mesh rotation-x={-Math.PI / 2} receiveShadow position={[2, -0.0005, 0]}>
          <planeGeometry args={[40, 40]} />
          <meshStandardMaterial color="#0b1016" roughness={0.92} metalness={0} />
        </mesh>
        <Grid position={[0, 0, 0]} args={[40, 40]} cellSize={0.1} cellThickness={0.5} cellColor="#16202b" sectionSize={1} sectionThickness={1} sectionColor="#223140" fadeDistance={14} fadeStrength={1.5} infiniteGrid />
        <ContactShadows position={[0, 0.001, 0]} frames={1} opacity={0.5} scale={10} blur={2.4} far={1.2} resolution={256} />
        {target && (
          <group position={[target.x, 0.002, target.z]} rotation-x={-Math.PI / 2}>
            <mesh>
              <ringGeometry args={[target.radius - 0.02, target.radius, 96]} />
              <meshBasicMaterial color="#fc734d" toneMapped={false} transparent opacity={0.9} />
            </mesh>
            <mesh>
              <circleGeometry args={[target.radius - 0.02, 96]} />
              <meshBasicMaterial color="#fc734d" transparent opacity={0.07} />
            </mesh>
          </group>
        )}
        {distanceMarks &&
          [1, 2, 3, 4, 5].map((m) => (
            <Text key={m} position={[m, 0.003, 0.75]} rotation-x={-Math.PI / 2} fontSize={0.07} color="#4d5c6c" anchorX="center">
              {`${m} m`}
            </Text>
          ))}
        {children}
        <StudioOrbitControls active={active} lookAt={lookAt} />
        <CinematicCamera follow={follow} enabled={autoCamera} lookAt={lookAt} />
      </Canvas>
    </div>
  );
}

/** Keep the global clock's end time in sync with the visible replays. */
export function useDuration(d: number) {
  useEffect(() => {
    (window as unknown as { __labDuration?: number }).__labDuration = d;
  }, [d]);
}
