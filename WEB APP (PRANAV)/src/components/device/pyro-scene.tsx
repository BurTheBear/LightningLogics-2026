"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { ContactShadows, Environment, Lightformer, RoundedBox } from "@react-three/drei";

/**
 * PyroBot, modelled in code: a small four-wheel car-style rover with an elevated
 * Logitech C925e camera mast, a 2"×3" USB-C power bank bay, side sensor strips,
 * a front light bar, an emergency stop, and the 100% passive AEGIS-DRAG rear
 * floor-dragging fire-blanket sled (zero arm motors). No model file or network needed.
 *
 * `progress` is a ref (0..1) that the page drives from scroll.
 */
export type PyroView = "hero" | "anatomy" | "story";

/** 0→1 between a and b, eased. */
const ss = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const PAN_X = 1.8;

export default function PyroScene({
  progress,
  view = "hero",
  paused = false,
  className,
}: {
  progress?: React.RefObject<number>;
  view?: PyroView;
  paused?: boolean;
  className?: string;
}) {
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    const sync = () => setHidden(document.hidden);
    sync();
    document.addEventListener("visibilitychange", sync);
    return () => document.removeEventListener("visibilitychange", sync);
  }, []);

  const isPaused = paused || hidden;

  const camera =
    view === "hero"
      ? { position: [0, 1.25, 6.4] as [number, number, number], fov: 26 }
      : view === "story"
        ? { position: [0.4, 2.3, 7.4] as [number, number, number], fov: 30 }
        : { position: [3.6, 2.4, 4.6] as [number, number, number], fov: 28 };
  const look: [number, number, number] = view === "story" ? [0.4, 0.5, 0] : [0, view === "hero" ? 0.45 : 0.4, 0];

  return (
    <Canvas
      className={className}
      frameloop="demand"
      dpr={[1, 1.5]}
      shadows
      camera={camera}
      gl={{ antialias: true, powerPreference: "default", toneMapping: THREE.ACESFilmicToneMapping, outputColorSpace: THREE.SRGBColorSpace }}
      onCreated={({ camera }) => camera.lookAt(...look)}
    >
      <DemandTicker paused={isPaused} />
      <ambientLight intensity={0.25} />
      <directionalLight position={[-3, 6, 4]} intensity={2.2} castShadow shadow-mapSize={[1024, 1024]} />
      <directionalLight position={[4, 2, -4]} intensity={1.4} color="#b9d2ff" />
      <pointLight position={[0, 0.6, 2.4]} intensity={2} distance={4} color="#ff8a4c" />

      {view === "story" && <FitStoryCamera look={look} />}
      <Robot progress={progress} view={view} />
      {view === "story" && <PanFire progress={progress} />}

      <ContactShadows frames={1} position={[0, -0.001, 0]} opacity={0.55} scale={view === "story" ? 14 : 7} blur={2.6} far={2} color="#000000" />

      {/* Studio lighting built locally (no HDR download) */}
      <Environment resolution={128}>
        <Lightformer form="rect" intensity={3} position={[0, 4, 2]} scale={[6, 2, 1]} rotation-x={Math.PI / 2} />
        <Lightformer form="rect" intensity={1.6} position={[-4, 1.5, 1]} scale={[2, 4, 1]} rotation-y={Math.PI / 2} />
        <Lightformer form="rect" intensity={1.2} color="#bcd4ff" position={[4, 1.5, -2]} scale={[2, 4, 1]} rotation-y={-Math.PI / 2} />
        <Lightformer form="ring" intensity={0.8} color="#ff9a5c" position={[0, 0.5, 4]} scale={1.5} />
      </Environment>
    </Canvas>
  );
}

/** Drives ~45 FPS demand rendering only while the stage is visible and the tab is active. */
function DemandTicker({ paused }: { paused: boolean }) {
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => {
    if (paused) return;
    invalidate();
    const id = window.setInterval(() => {
      invalidate();
    }, 22);
    return () => window.clearInterval(id);
  }, [paused, invalidate]);
  return null;
}

function Robot({
  progress,
  view,
}: {
  progress?: React.RefObject<number>;
  view: PyroView;
}) {
  const group = useRef<THREE.Group>(null);
  const sled = useRef<THREE.Group>(null);
  const wheels = useRef<THREE.Group[]>([]);
  // Shrink on narrow (portrait) screens so the robot never covers the copy
  const aspect = useThree((s) => s.viewport.aspect);
  const fit = view === "hero" ? Math.min(1, Math.max(0.55, aspect / 1.6)) : 1;

  const shell = useMemo(
    () => new THREE.MeshPhysicalMaterial({ color: "#ebe8e2", roughness: 0.38, clearcoat: 0.45, clearcoatRoughness: 0.35 }),
    [],
  );
  const graphite = useMemo(() => new THREE.MeshStandardMaterial({ color: "#2b2926", roughness: 0.4, metalness: 0.55 }), []);
  const rubber = useMemo(() => new THREE.MeshStandardMaterial({ color: "#161514", roughness: 0.92 }), []);
  const steel = useMemo(() => new THREE.MeshStandardMaterial({ color: "#b8bcc2", roughness: 0.28, metalness: 0.9 }), []);
  const glass = useMemo(
    () => new THREE.MeshPhysicalMaterial({ color: "#0c0d10", roughness: 0.05, metalness: 0.3, clearcoat: 1 }),
    [],
  );
  const blanket = useMemo(() => new THREE.MeshStandardMaterial({ color: "#d5dde3", roughness: 0.72 }), []);
  const hem = useMemo(() => new THREE.MeshStandardMaterial({ color: "#fc734d", roughness: 0.6 }), []);
  const ember = useMemo(
    () => new THREE.MeshStandardMaterial({ color: "#ff6a2b", emissive: "#ff5a14", emissiveIntensity: 2.2, toneMapped: false }),
    [],
  );

  useEffect(() => {
    return () => {
      shell.dispose();
      graphite.dispose();
      rubber.dispose();
      steel.dispose();
      glass.dispose();
      blanket.dispose();
      hem.dispose();
      ember.dispose();
    };
  }, [shell, graphite, rubber, steel, glass, blanket, hem, ember]);
  const wheelSpots: [number, number][] = [
    [0.68, 0.68],
    [0.68, -0.68],
    [-0.68, 0.68],
    [-0.68, -0.68],
  ];

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const t = state.clock.elapsedTime;
    const p = progress?.current ?? 0;

    if (view === "story") {
      // Drive in to 1.0 ft standoff, glide past to drag passive AEGIS-DRAG blanket across fire, then clear
      const approach = lerp(-4.6, 0.15, ss(0, 0.35, p));
      const dragPass = lerp(0, 2.35, ss(0.52, 0.78, p));
      const x = approach + dragPass;
      if (group.current) {
        group.current.position.set(x, Math.sin(t * 1.4) * 0.004, 0);
        group.current.rotation.y = 0;
      }
      wheels.current.forEach((w) => w && (w.rotation.y = -x / 0.24));
      if (sled.current) {
        sled.current.rotation.z = Math.sin(t * 4.0) * 0.015;
      }
      return;
    }

    if (group.current) {
      const base = view === "hero" ? -0.6 : 0.65;
      group.current.rotation.y = base + p * Math.PI * 1.1 + Math.sin(t * 0.25) * 0.08;
      group.current.position.y = Math.sin(t * 1.4) * 0.006;
    }
    // Wheels creep forward slowly so it reads as a vehicle
    wheels.current.forEach((w) => w && (w.rotation.y -= dt * 0.6));
    if (sled.current) {
      sled.current.rotation.z = Math.sin(t * 2.2) * 0.01;
    }
  });

  return (
    <group ref={group} scale={fit}>
      {/* Wheels */}
      {wheelSpots.map(([x, z], i) => (
        <group key={i} position={[x, 0.24, z]}>
          <group ref={(el) => { if (el) wheels.current[i] = el; }} rotation-x={Math.PI / 2}>
            <mesh material={rubber} castShadow>
              <cylinderGeometry args={[0.24, 0.24, 0.18, 36]} />
            </mesh>
            <mesh position={[0, z > 0 ? 0.092 : -0.092, 0]} material={steel}>
              <cylinderGeometry args={[0.14, 0.14, 0.01, 6]} />
            </mesh>
            <mesh position={[0, z > 0 ? 0.096 : -0.096, 0]} material={graphite}>
              <cylinderGeometry args={[0.05, 0.05, 0.01, 20]} />
            </mesh>
          </group>
        </group>
      ))}

      {/* Chassis + body */}
      <RoundedBox args={[2.1, 0.26, 1.12]} radius={0.1} smoothness={5} position={[0, 0.38, 0]} material={graphite} castShadow />
      <RoundedBox args={[1.96, 0.34, 1.08]} radius={0.15} smoothness={6} position={[-0.02, 0.62, 0]} material={shell} castShadow receiveShadow />
      {/* Sloped nose */}
      <RoundedBox args={[0.42, 0.22, 1.02]} radius={0.1} smoothness={5} position={[0.86, 0.52, 0]} rotation-z={-0.35} material={shell} castShadow />

      {/* Front light bar + side sensor strips */}
      <RoundedBox args={[0.04, 0.05, 0.86]} radius={0.02} position={[1.06, 0.42, 0]} material={ember} />
      {[0.57, -0.57].map((z) => (
        <RoundedBox key={z} args={[1.5, 0.035, 0.02]} radius={0.01} position={[-0.05, 0.56, z]} material={graphite} />
      ))}

      {/* Elevated Logitech C925e Webcam Mast (front deck) */}
      <group position={[0.62, 0.79, 0]}>
        <RoundedBox args={[0.08, 0.34, 0.36]} radius={0.02} position={[0, 0.17, 0]} material={steel} castShadow />
        <RoundedBox args={[0.18, 0.16, 0.62]} radius={0.04} position={[0.04, 0.36, 0]} material={graphite} castShadow />
        <mesh position={[0.14, 0.36, 0]} rotation-z={-Math.PI / 2} material={glass}>
          <cylinderGeometry args={[0.055, 0.06, 0.04, 24]} />
        </mesh>
      </group>

      {/* Top-deck 2"×3" USB-C Power Bank Bay */}
      <group position={[0.0, 0.86, 0]}>
        <RoundedBox args={[0.58, 0.16, 0.42]} radius={0.03} material={graphite} castShadow />
        <RoundedBox args={[0.06, 0.18, 0.44]} radius={0.01} position={[-0.14, 0, 0]} material={rubber} />
        <RoundedBox args={[0.06, 0.18, 0.44]} radius={0.01} position={[0.14, 0, 0]} material={rubber} />
      </group>

      {/* Emergency stop, rear corner */}
      <group position={[-0.75, 0.79, 0.34]}>
        <mesh material={graphite}>
          <cylinderGeometry args={[0.09, 0.09, 0.03, 24]} />
        </mesh>
        <mesh position={[0, 0.04, 0]} castShadow>
          <cylinderGeometry args={[0.068, 0.072, 0.055, 24]} />
          <meshStandardMaterial color="#d0261b" roughness={0.35} />
        </mesh>
      </group>

      {/* AEGIS-DRAG Passive Rear Trailing Fire-Blanket Sled (Zero Arm Motors) */}
      <group ref={sled} position={[-1.08, 0.38, 0]}>
        {/* Rigid rear aluminum tow struts + passive cross-spreader bar */}
        <RoundedBox args={[0.32, 0.04, 0.04]} radius={0.01} position={[-0.12, 0.06, 0.36]} rotation-z={0.42} material={steel} />
        <RoundedBox args={[0.32, 0.04, 0.04]} radius={0.01} position={[-0.12, 0.06, -0.36]} rotation-z={0.42} material={steel} />
        <RoundedBox args={[0.07, 0.05, 1.18]} radius={0.02} position={[-0.26, -0.02, 0]} material={steel} castShadow />
        {/* Drape transition onto floor */}
        <RoundedBox args={[0.42, 0.025, 1.12]} radius={0.01} position={[-0.44, -0.18, 0]} rotation-z={0.82} material={blanket} castShadow />
        {/* Trailing floor-dragging fiberglass fire blanket sheet */}
        <RoundedBox args={[1.18, 0.028, 1.14]} radius={0.01} position={[-1.14, -0.34, 0]} material={blanket} castShadow receiveShadow />
        {/* High-visibility cantaloupe heat-resistant perimeter hem & weighted rear skid */}
        <RoundedBox args={[0.06, 0.034, 1.16]} radius={0.01} position={[-1.72, -0.34, 0]} material={hem} />
      </group>
    </group>
  );
}

/** The story's pan fire, smothered as PyroBot drags the passive AEGIS-DRAG blanket smoothly across it. */
function PanFire({ progress }: { progress?: React.RefObject<number> }) {
  const flames = useRef<THREE.Group>(null);
  const light = useRef<THREE.PointLight>(null);

  const flameMat = useMemo(
    () =>
      new THREE.MeshBasicMaterial({ color: "#ff5a14", transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }),
    [],
  );
  const coreMat = useMemo(
    () =>
      new THREE.MeshBasicMaterial({ color: "#ffc25a", transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }),
    [],
  );

  useEffect(() => {
    return () => {
      flameMat.dispose();
      coreMat.dispose();
    };
  }, [flameMat, coreMat]);

  useFrame((state) => {
    const t = state.clock.elapsedTime;
    const p = progress?.current ?? 0;
    const fire = ss(0.02, 0.1, p) * (1 - ss(0.68, 0.76, p));
    if (flames.current) {
      flames.current.visible = fire > 0.01;
      const f = 1 + Math.sin(t * 13) * 0.08 + Math.sin(t * 7.3) * 0.06;
      flames.current.scale.set(fire * (1 + Math.sin(t * 9) * 0.05), fire * f, fire);
    }
    if (light.current) light.current.intensity = fire * (6 + Math.sin(t * 17) * 1.5);
  });

  return (
    <group>
      {/* Pan */}
      <group position={[PAN_X, 0, 0]}>
        <mesh position={[0, 0.06, 0]} castShadow>
          <cylinderGeometry args={[0.36, 0.3, 0.12, 36, 1, true]} />
          <meshStandardMaterial color="#26282c" metalness={0.7} roughness={0.35} side={THREE.DoubleSide} />
        </mesh>
        <mesh position={[0, 0.005, 0]}>
          <cylinderGeometry args={[0.3, 0.3, 0.01, 36]} />
          <meshStandardMaterial color="#1c1d20" metalness={0.6} roughness={0.4} />
        </mesh>
        <mesh position={[0.62, 0.1, 0]} rotation-z={0.12} castShadow>
          <boxGeometry args={[0.55, 0.04, 0.07]} />
          <meshStandardMaterial color="#1b1a19" roughness={0.6} />
        </mesh>
        <group ref={flames} position={[0, 0.1, 0]}>
          <mesh position={[0, 0.28, 0]} material={flameMat}>
            <coneGeometry args={[0.26, 0.62, 20, 1, true]} />
          </mesh>
          <mesh position={[0.1, 0.2, 0.06]} rotation-z={-0.2} material={flameMat}>
            <coneGeometry args={[0.14, 0.42, 16, 1, true]} />
          </mesh>
          <mesh position={[0, 0.17, 0]} material={coreMat}>
            <coneGeometry args={[0.13, 0.32, 16, 1, true]} />
          </mesh>
        </group>
        <pointLight ref={light} position={[0, 0.5, 0]} color="#ff7a2a" distance={3.5} />
      </group>
    </group>
  );
}

/** On tall phone screens, pull the story camera back so the robot and the pan both fit. */
function FitStoryCamera({ look }: { look: [number, number, number] }) {
  const camera = useThree((s) => s.camera);
  const size = useThree((s) => s.size);
  const invalidate = useThree((s) => s.invalidate);
  const [lx, ly, lz] = look;
  useEffect(() => {
    const aspect = size.width / size.height;
    const k = aspect < 1.4 ? Math.min(3, 1.1 / aspect) : 1;
    camera.position.set(lx + (k > 1 ? 0.3 : 0), 2.3 * Math.sqrt(k), 7.4 * k);
    camera.lookAt(lx, ly, lz);
    invalidate();
  }, [camera, size, lx, ly, lz, invalidate]);
  return null;
}
