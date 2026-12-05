"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { ContactShadows, Environment, Lightformer, RoundedBox } from "@react-three/drei";

/**
 * PyroBot, modelled in code directly from the real built robot:
 * Freenove 4WD black dual-deck acrylic chassis (FNK0041) with 4 yellow 5-spoke wheels,
 * brass standoffs, yellow TT motors, front HC-SR04 ultrasonic sensor, Qualcomm Arduino UNO Q
 * with glowing blue LED matrix, crimson-red 3D-printed side truss walls & soaring 39°
 * open-grid aerial lattice rack on twin perforated silver aluminum struts, inclined beige
 * USB-C power bank, ribbed black USB-C hub, elevated front Logitech C925e webcam with
 * glowing emerald LED, and the signature front bright-yellow woven fire blanket canopy.
 *
 * Coordinate system: +X = forward (toward PAN_X = 1.8), +Y = up (floor = 0), Z = left/right.
 * `progress` is a ref (0..1) that the page drives from scroll.
 */
export type PyroView = "hero" | "anatomy" | "story";

/** 0→1 between a and b, eased. */
const ss = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

const PAN_X = 1.8;
const WHEEL_RADIUS = 0.24;
/** Negative Z-rotation lifts the -X (rear) end upward at 39° toward (-X, +Y). */
const RACK_TILT_RAD = -(39 * Math.PI) / 180;

/** Extruded crimson-red 3D-printed side truss wall matching the real built profile & cutouts. */
function createSideTrussGeometry(): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-0.95, 0.51);
  shape.lineTo(0.35, 0.51);
  shape.lineTo(0.35, 1.08);
  shape.lineTo(0.18, 1.03);
  shape.lineTo(-0.83, 1.72);
  shape.lineTo(-0.95, 1.72);
  shape.closePath();

  // Rear tall vertical weight-saving cutout
  const rearHole = new THREE.Path();
  rearHole.moveTo(-0.82, 0.67);
  rearHole.lineTo(-0.82, 1.21);
  rearHole.lineTo(-0.62, 1.21);
  rearHole.lineTo(-0.62, 0.67);
  rearHole.closePath();
  shape.holes.push(rearHole);

  // Mid-front large trapezoidal cutout exposing the power bank & orange PD cable
  const midHole = new THREE.Path();
  midHole.moveTo(-0.42, 0.63);
  midHole.lineTo(-0.42, 1.19);
  midHole.lineTo(0.02, 0.96);
  midHole.lineTo(0.02, 0.63);
  midHole.closePath();
  shape.holes.push(midHole);

  // Front compact truss cutout behind the front post
  const frontHole = new THREE.Path();
  frontHole.moveTo(0.13, 0.63);
  frontHole.lineTo(0.13, 0.93);
  frontHole.lineTo(0.26, 0.96);
  frontHole.lineTo(0.26, 0.63);
  frontHole.closePath();
  shape.holes.push(frontHole);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.042,
    bevelEnabled: true,
    bevelThickness: 0.007,
    bevelSize: 0.006,
    bevelSegments: 2,
  });
  geo.translate(0, 0, -0.021);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Parametric draped woven fire blanket geometry extending forward (+X) from the canopy pivot
 * with soft pillowed top, draped side skirts, and naturally pleated front apron reaching the floor.
 */
function createBlanketGeometry(): THREE.BufferGeometry {
  const segU = 44;
  const segV = 40;
  const cols = segV + 1;
  const rows = segU + 1;
  const positions = new Float32Array(rows * cols * 3);
  const uvs = new Float32Array(rows * cols * 2);

  let pIdx = 0;
  let uvIdx = 0;

  for (let iu = 0; iu <= segU; iu++) {
    const u = iu / segU; // 0 = rear tuck beneath webcam, 0.60 = front hood bar, 1 = apron hem
    const tFront = clamp((u - 0.6) / 0.4, 0, 1);
    const tFrontEase = tFront * tFront * (3 - 2 * tFront);

    for (let iv = 0; iv <= segV; iv++) {
      const v = iv / segV;
      const s = (v - 0.5) * 2; // -1..+1 across Z
      const absS = Math.abs(s);
      const signS = s < 0 ? -1 : 1;
      const tSide = clamp((absS - 0.66) / 0.34, 0, 1);
      const tSideEase = tSide * tSide * (3 - 2 * tSide);

      // Base top coordinates over the forward hood frame
      const uTop = Math.min(1, u / 0.6);
      const sTop = Math.min(1, absS / 0.66);

      let x = lerp(-0.04, 0.87, uTop);
      let z = signS * lerp(0, 0.54, sTop);

      // Soft front cascading extension + organic pleated drapery
      const frontPleat =
        tFront * tFront * (Math.sin(s * 9.5 + 0.35) * 0.032 + Math.sin(s * 16.5 - 0.7) * 0.012);
      x += Math.pow(tFront, 1.15) * 0.43 + tFront * tSide * 0.07 + frontPleat;

      // Side skirt flare + subtle hanging cloth wave
      const sideWave = tSide * tSide * Math.sin(u * 13.5 + 0.4) * 0.02;
      z += signS * (Math.pow(tSide, 1.2) * 0.1 + tFrontEase * absS * 0.11 + sideWave);

      // Vertical surface: softly pillowed hood top + rear tuck + smooth rounded corner drape
      let y = 0.078;
      // Subtle center fabric drape tension across the skeletal hood opening
      const centerWeight = (1 - Math.pow(uTop * 2 - 1, 2)) * (1 - sTop * sTop);
      y -= centerWeight * 0.018;
      // Rear edge gently tucks down under the webcam mount
      if (u < 0.09) {
        const rearT = (0.09 - u) / 0.09;
        y -= rearT * rearT * 0.055;
      }

      // Smooth front apron drop + side skirt drop combined cleanly at corners
      const frontDrop = 0.495 * Math.pow(tFront, 1.08);
      const sideDrop = 0.39 * Math.pow(tSide, 1.14);
      const shoulderRound = 0.018 * (tFrontEase * (1 - tFront) + tSideEase * (1 - tSide));
      const combinedDrop = Math.min(0.495, frontDrop + sideDrop - 0.72 * frontDrop * sideDrop);
      y -= combinedDrop + shoulderRound;

      // Slight vertical hem wave along the draped front apron folds
      y += Math.abs(frontPleat) * 0.32;

      positions[pIdx++] = x;
      positions[pIdx++] = y;
      positions[pIdx++] = z;

      uvs[uvIdx++] = u;
      uvs[uvIdx++] = v;
    }
  }

  const indices: number[] = [];
  for (let iu = 0; iu < segU; iu++) {
    for (let iv = 0; iv < segV; iv++) {
      const a = iu * cols + iv;
      const b = a + 1;
      const c = (iu + 1) * cols + iv;
      const d = c + 1;
      // Winding (a, b, c) and (b, d, c) gives upward +Y normals
      indices.push(a, b, c, b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/** Tiny procedural woven fiberglass-cloth bump texture for the bright yellow fire blanket. */
function createClothBumpTexture(): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const size = 64;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  ctx.fillStyle = "#808080";
  ctx.fillRect(0, 0, size, size);
  const step = 4;
  for (let y = 0; y < size; y += step) {
    for (let x = 0; x < size; x += step) {
      const alt = ((x / step) + (y / step)) % 2 === 0;
      ctx.fillStyle = alt ? "#b8b8b8" : "#565656";
      ctx.fillRect(x, y, step - 1, step - 1);
      ctx.fillStyle = alt ? "#9c9c9c" : "#6c6c6c";
      ctx.fillRect(x + 1, y + 1, step - 2, step - 2);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(16, 16);
  return tex;
}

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
      ? { position: [0.15, 1.85, 7.6] as [number, number, number], fov: 28 }
      : view === "story"
        ? { position: [0.35, 2.5, 8.1] as [number, number, number], fov: 30 }
        : { position: [4.2, 2.85, 5.5] as [number, number, number], fov: 29 };
  const look: [number, number, number] =
    view === "story" ? [0.35, 0.72, 0] : [0.12, view === "hero" ? 0.92 : 0.86, 0];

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
      <ambientLight intensity={0.38} />
      <directionalLight
        position={[-2.8, 6.5, 4.5]}
        intensity={2.4}
        castShadow
        shadow-mapSize={[1024, 1024]}
        shadow-camera-left={-4.2}
        shadow-camera-right={4.2}
        shadow-camera-top={4.2}
        shadow-camera-bottom={-4.2}
      />
      <directionalLight position={[4.5, 3.2, -4.2]} intensity={1.5} color="#c7dcff" />
      <pointLight position={[1.2, 1.1, 2.8]} intensity={1.4} distance={6} color="#fff2e2" />

      {view === "story" && <FitStoryCamera look={look} />}
      <Robot progress={progress} view={view} />
      {view === "story" && <PanFire progress={progress} />}

      <ContactShadows frames={1} position={[0, -0.001, 0]} opacity={0.55} scale={view === "story" ? 14 : 8.5} blur={2.5} far={3} color="#000000" />

      {/* Studio lighting built locally (no HDR download) */}
      <Environment resolution={128}>
        <Lightformer form="rect" intensity={3} position={[0, 4.5, 2]} scale={[6.5, 2.2, 1]} rotation-x={Math.PI / 2} />
        <Lightformer form="rect" intensity={1.7} position={[-4.5, 2.0, 1]} scale={[2.2, 4.5, 1]} rotation-y={Math.PI / 2} />
        <Lightformer form="rect" intensity={1.3} color="#bcd4ff" position={[4.5, 2.0, -2]} scale={[2.2, 4.5, 1]} rotation-y={-Math.PI / 2} />
        <Lightformer form="ring" intensity={0.8} color="#fff0dc" position={[0, 0.8, 4.5]} scale={1.8} />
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
  const canopy = useRef<THREE.Group>(null);
  const wheels = useRef<THREE.Group[]>([]);
  const greenLedRef = useRef<THREE.MeshStandardMaterial>(null);

  // Shrink on narrow (portrait) screens so the robot never covers the copy
  const aspect = useThree((s) => s.viewport.aspect);
  const fit = view === "hero" ? Math.min(1, Math.max(0.54, aspect / 1.55)) : 1;

  // Materials matching the real built PyroBot car
  const clothBump = useMemo(() => createClothBumpTexture(), []);
  const chassisAcrylic = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: "#121519",
        roughness: 0.28,
        metalness: 0.14,
        clearcoat: 0.55,
        clearcoatRoughness: 0.28,
      }),
    [],
  );
  const darkMetal = useMemo(() => new THREE.MeshStandardMaterial({ color: "#1A1E24", roughness: 0.36, metalness: 0.72 }), []);
  const brass = useMemo(() => new THREE.MeshStandardMaterial({ color: "#D4AF37", roughness: 0.26, metalness: 0.88 }), []);
  const aluminum = useMemo(() => new THREE.MeshStandardMaterial({ color: "#CFD6DE", roughness: 0.25, metalness: 0.9 }), []);
  const redPla = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: "#C81E24",
        roughness: 0.42,
        metalness: 0.04,
        clearcoat: 0.22,
        clearcoatRoughness: 0.48,
      }),
    [],
  );
  const rubber = useMemo(() => new THREE.MeshStandardMaterial({ color: "#161719", roughness: 0.92, metalness: 0.02 }), []);
  const wheelYellow = useMemo(() => new THREE.MeshStandardMaterial({ color: "#F5C518", roughness: 0.32, metalness: 0.06 }), []);
  const pcbTeal = useMemo(() => new THREE.MeshStandardMaterial({ color: "#0A2E3C", roughness: 0.42, metalness: 0.22 }), []);
  const pcbBlue = useMemo(() => new THREE.MeshStandardMaterial({ color: "#1452A8", roughness: 0.45, metalness: 0.18 }), []);
  const ledBlue = useMemo(
    () => new THREE.MeshStandardMaterial({ color: "#38CCFF", emissive: "#24B8FF", emissiveIntensity: 2.5, toneMapped: false }),
    [],
  );
  const powerBankBeige = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: "#DDD0BC",
        roughness: 0.38,
        metalness: 0.04,
        clearcoat: 0.35,
        clearcoatRoughness: 0.32,
      }),
    [],
  );
  const powerBankLabel = useMemo(() => new THREE.MeshStandardMaterial({ color: "#C2B39C", roughness: 0.62, metalness: 0.02 }), []);
  const orangeCable = useMemo(() => new THREE.MeshStandardMaterial({ color: "#E85D2A", roughness: 0.68, metalness: 0.04 }), []);
  const webcamBody = useMemo(() => new THREE.MeshStandardMaterial({ color: "#1E2127", roughness: 0.46, metalness: 0.18 }), []);
  const glass = useMemo(
    () => new THREE.MeshPhysicalMaterial({ color: "#090B0F", roughness: 0.05, metalness: 0.25, clearcoat: 1 }),
    [],
  );
  const estopRed = useMemo(
    () => new THREE.MeshPhysicalMaterial({ color: "#D82222", roughness: 0.28, clearcoat: 0.6 }),
    [],
  );
  const whitePlastic = useMemo(() => new THREE.MeshStandardMaterial({ color: "#E5E7EB", roughness: 0.5 }), []);
  const blanketYellow = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: "#F6DF34",
        roughness: 0.88,
        metalness: 0.0,
        sheen: 0.45,
        sheenRoughness: 0.82,
        sheenColor: new THREE.Color("#FFF5A0"),
        bumpMap: clothBump ?? undefined,
        bumpScale: 0.009,
        side: THREE.DoubleSide,
      }),
    [clothBump],
  );

  // Custom procedural geometries (side truss walls, sculpted fire blanket, cables, shared hardware)
  const sideTrussGeo = useMemo(() => createSideTrussGeometry(), []);
  const blanketGeo = useMemo(() => createBlanketGeometry(), []);
  const treadGeo = useMemo(() => new THREE.BoxGeometry(0.032, 0.018, 0.195), []);
  const perfHoleGeo = useMemo(() => new THREE.CylinderGeometry(0.013, 0.013, 0.031, 10), []);
  const ledPixelGeo = useMemo(() => new THREE.BoxGeometry(0.022, 0.008, 0.022), []);

  const orangeCableGeo = useMemo(() => {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.42, 0.66, -0.18),
      new THREE.Vector3(-0.22, 0.54, -0.34),
      new THREE.Vector3(0.04, 0.56, -0.36),
      new THREE.Vector3(0.24, 0.62, -0.26),
    ]);
    return new THREE.TubeGeometry(curve, 22, 0.013, 8, false);
  }, []);

  const webcamCableGeo = useMemo(() => {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.58, 1.22, -0.16),
      new THREE.Vector3(0.46, 1.06, -0.24),
      new THREE.Vector3(0.36, 0.78, -0.28),
      new THREE.Vector3(0.29, 0.64, -0.24),
    ]);
    return new THREE.TubeGeometry(curve, 20, 0.011, 8, false);
  }, []);

  const deckCableGeo = useMemo(() => {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.22, 0.61, -0.22),
      new THREE.Vector3(0.16, 0.54, 0.08),
      new THREE.Vector3(0.34, 0.54, 0.28),
      new THREE.Vector3(0.44, 0.57, 0.16),
    ]);
    return new THREE.TubeGeometry(curve, 18, 0.011, 8, false);
  }, []);

  useEffect(() => {
    return () => {
      clothBump?.dispose();
      chassisAcrylic.dispose();
      darkMetal.dispose();
      brass.dispose();
      aluminum.dispose();
      redPla.dispose();
      rubber.dispose();
      wheelYellow.dispose();
      pcbTeal.dispose();
      pcbBlue.dispose();
      ledBlue.dispose();
      powerBankBeige.dispose();
      powerBankLabel.dispose();
      orangeCable.dispose();
      webcamBody.dispose();
      glass.dispose();
      estopRed.dispose();
      whitePlastic.dispose();
      blanketYellow.dispose();
      sideTrussGeo.dispose();
      blanketGeo.dispose();
      treadGeo.dispose();
      perfHoleGeo.dispose();
      ledPixelGeo.dispose();
      orangeCableGeo.dispose();
      webcamCableGeo.dispose();
      deckCableGeo.dispose();
    };
  }, [
    clothBump,
    chassisAcrylic,
    darkMetal,
    brass,
    aluminum,
    redPla,
    rubber,
    wheelYellow,
    pcbTeal,
    pcbBlue,
    ledBlue,
    powerBankBeige,
    powerBankLabel,
    orangeCable,
    webcamBody,
    glass,
    estopRed,
    whitePlastic,
    blanketYellow,
    sideTrussGeo,
    blanketGeo,
    treadGeo,
    perfHoleGeo,
    ledPixelGeo,
    orangeCableGeo,
    webcamCableGeo,
    deckCableGeo,
  ]);

  // 4× wheel placements: Freenove 4WD wheelbase centered under the dual-deck chassis
  const wheelSpots: [number, number][] = [
    [0.46, 0.68],
    [0.46, -0.68],
    [-0.52, 0.68],
    [-0.52, -0.68],
  ];
  // 6 machined brass hex standoffs bridging lower & upper smoked acrylic decks
  const standoffSpots: [number, number][] = [
    [-0.78, 0.45],
    [-0.78, -0.45],
    [-0.03, 0.45],
    [-0.03, -0.45],
    [0.68, 0.45],
    [0.68, -0.45],
  ];
  // Lattice rack 4 longitudinal spars × 6 transverse cross-rungs (3×5 open grid)
  const latticeSparZ = [-0.64, -0.22, 0.22, 0.64];
  const latticeRungX = [0.18, -0.17, -0.52, -0.87, -1.22, -1.57];
  const strutPerfX = [-0.65, -0.52, -0.39, -0.26, -0.13, 0.0, 0.13, 0.26, 0.39, 0.52, 0.65];
  const spokeAngles = [0, 1, 2, 3, 4].map((k) => (k * Math.PI * 2) / 5);
  const treadAngles = Array.from({ length: 16 }, (_, k) => (k * Math.PI * 2) / 16);

  // Active Qualcomm Arduino UNO Q blue LED matrix pixels (5 × 7 micro-grid)
  const ledMatrixCoords = useMemo(() => {
    const pts: [number, number][] = [];
    for (let r = 0; r < 5; r++) {
      for (let c = 0; c < 7; c++) {
        // Subtle shield / status matrix lighting pattern
        const border = r === 0 || r === 4 || c === 0 || c === 6;
        const core = r === 2 && c >= 2 && c <= 4;
        const inner = (r === 1 || r === 3) && c === 3;
        if (border || core || inner) {
          pts.push([-0.14 + c * 0.038, -0.076 + r * 0.038]);
        }
      }
    }
    return pts;
  }, []);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const t = state.clock.elapsedTime;
    const p = progress?.current ?? 0;

    if (greenLedRef.current) {
      greenLedRef.current.emissiveIntensity = 2.6 + Math.sin(t * 4.2) * 0.65;
    }

    if (view === "story") {
      // 1) Drive in from patrol to calibrated 0.25 ft (7.62 cm) camera-to-fire stop right before PAN_X = 1.8
      const approach = lerp(-3.7, -0.62, ss(0.0, 0.42, p));
      // 2) Advance smoothly so the front bright-yellow blanket centers directly over the flaming pan
      const smotherAdvance = lerp(0, 1.08, ss(0.5, 0.68, p));
      // 3) Clear back slightly once fire is confirmed out
      const clearBack = lerp(0, -0.56, ss(0.82, 0.98, p));
      const x = approach + smotherAdvance + clearBack;

      // Subtle braking pitch as PyroBot stops at standoff
      const brakeDip = Math.sin(ss(0.36, 0.44, p) * Math.PI) * -0.022;
      if (group.current) {
        group.current.position.set(x, Math.sin(t * 1.6) * 0.003, 0);
        group.current.rotation.set(0, 0, brakeDip);
      }

      // Spin 4 yellow 5-spoke wheels in exact sync with forward/reverse displacement along +X
      wheels.current.forEach((w) => {
        if (w) w.rotation.z = -x / WHEEL_RADIUS;
      });

      // Keep front yellow blanket slightly lifted while cruising so it clears the pan rim,
      // then smoothly drape it down over the pan to smother the fire cleanly
      if (canopy.current) {
        const drape = ss(0.56, 0.72, p) * (1 - ss(0.82, 0.94, p));
        canopy.current.position.y = lerp(0.51, 0.445, drape);
        canopy.current.rotation.z = lerp(0.078, -0.015, drape) + Math.sin(t * 2.8) * 0.004;
      }
      return;
    }

    if (group.current) {
      const base = view === "hero" ? -0.58 : 0.62;
      group.current.rotation.set(0, base + p * Math.PI * 1.1 + Math.sin(t * 0.25) * 0.07, 0);
      group.current.position.set(0, Math.sin(t * 1.4) * 0.005, 0);
    }
    // Wheels creep forward gently so it reads as an active rover
    wheels.current.forEach((w) => {
      if (w) w.rotation.z -= dt * 0.55;
    });
    if (canopy.current) {
      canopy.current.position.y = 0.445;
      canopy.current.rotation.z = -0.015 + Math.sin(t * 2.0) * 0.005;
    }
  });

  return (
    <group ref={group} scale={fit}>
      {/* ==================================================================== */}
      {/* 1. FREENOVE 4WD DUAL-DECK BLACK ACRYLIC CHASSIS + 4× YELLOW 5-SPOKE WHEELS */}
      {/* ==================================================================== */}

      {/* 4× Iconic Yellow 5-Spoke Wheels with Black Grooved Rubber Tires */}
      {wheelSpots.map(([x, z], i) => {
        const outerSign = z > 0 ? 1 : -1;
        return (
          <group key={i} position={[x, WHEEL_RADIUS, z]}>
            <group
              ref={(el) => {
                if (el) wheels.current[i] = el;
              }}
            >
              {/* Main grooved rubber tire cylinder */}
              <mesh rotation-x={Math.PI / 2} material={rubber} castShadow receiveShadow>
                <cylinderGeometry args={[WHEEL_RADIUS, WHEEL_RADIUS, 0.19, 32]} />
              </mesh>
              {/* Raised rubber tread lugs around circumference */}
              {treadAngles.map((ang, ti) => (
                <mesh
                  key={ti}
                  geometry={treadGeo}
                  material={rubber}
                  position={[Math.cos(ang) * (WHEEL_RADIUS - 0.002), Math.sin(ang) * (WHEEL_RADIUS - 0.002), 0]}
                  rotation-z={ang - Math.PI / 2}
                />
              ))}
              {/* Recessed dark inner wheel well */}
              <mesh rotation-x={Math.PI / 2} material={chassisAcrylic}>
                <cylinderGeometry args={[0.172, 0.172, 0.165, 24]} />
              </mesh>
              {/* Bright Yellow 5-Spoke Rim (rendered on outer & inner face) */}
              {[outerSign * 0.084, -outerSign * 0.084].map((faceZ, fi) => (
                <group key={fi} position={[0, 0, faceZ]}>
                  {/* Outer yellow rim lip */}
                  <mesh material={wheelYellow}>
                    <torusGeometry args={[0.165, 0.021, 10, 28]} />
                  </mesh>
                  {/* 5 chunky yellow spokes */}
                  {spokeAngles.map((ang, si) => (
                    <mesh
                      key={si}
                      position={[Math.cos(ang) * 0.095, Math.sin(ang) * 0.095, 0]}
                      rotation-z={ang}
                      material={wheelYellow}
                    >
                      <boxGeometry args={[0.135, 0.038, 0.018]} />
                    </mesh>
                  ))}
                  {/* Central yellow hub boss */}
                  <mesh rotation-x={Math.PI / 2} material={wheelYellow}>
                    <cylinderGeometry args={[0.056, 0.056, 0.022, 18]} />
                  </mesh>
                  {/* White TT shaft slot tip */}
                  <mesh rotation-x={Math.PI / 2} position={[0, 0, fi === 0 ? outerSign * 0.008 : -outerSign * 0.008]} material={whitePlastic}>
                    <cylinderGeometry args={[0.02, 0.02, 0.016, 12]} />
                  </mesh>
                </group>
              ))}
            </group>
          </group>
        );
      })}

      {/* Lower Smoked Black Acrylic Deck (FNK0041) */}
      <RoundedBox args={[1.76, 0.034, 0.86]} radius={0.012} smoothness={3} position={[-0.04, 0.21, 0]} material={chassisAcrylic} castShadow receiveShadow />
      {/* Rear & front wider acrylic bumper plates */}
      <RoundedBox args={[0.24, 0.034, 1.12]} radius={0.012} smoothness={3} position={[-0.84, 0.21, 0]} material={chassisAcrylic} castShadow />
      <RoundedBox args={[0.22, 0.034, 1.08]} radius={0.012} smoothness={3} position={[0.74, 0.21, 0]} material={chassisAcrylic} castShadow />

      {/* Upper Smoked Black Acrylic Deck (FNK0041) */}
      <RoundedBox args={[1.74, 0.036, 1.1]} radius={0.014} smoothness={3} position={[-0.04, 0.485, 0]} material={chassisAcrylic} castShadow receiveShadow />

      {/* 6 Machined Brass Hex Standoffs + top silver screws */}
      {standoffSpots.map(([sx, sz], i) => (
        <group key={i} position={[sx, 0.348, sz]}>
          <mesh material={brass} castShadow>
            <cylinderGeometry args={[0.027, 0.027, 0.245, 6]} />
          </mesh>
          <mesh position={[0, 0.16, 0]} material={aluminum}>
            <cylinderGeometry args={[0.02, 0.02, 0.014, 10]} />
          </mesh>
        </group>
      ))}

      {/* 4× Yellow TT Gear Motors tucked inside lower deck */}
      {wheelSpots.map(([wx, wz], i) => {
        const sideSign = wz > 0 ? 1 : -1;
        return (
          <group key={i} position={[wx, 0.245, sideSign * 0.34]}>
            <RoundedBox args={[0.26, 0.11, 0.14]} radius={0.015} smoothness={2} material={wheelYellow} />
            {/* White motor output axle bridging to wheel */}
            <mesh position={[0, 0, sideSign * 0.15]} rotation-x={Math.PI / 2} material={whitePlastic}>
              <cylinderGeometry args={[0.022, 0.022, 0.22, 10]} />
            </mesh>
          </group>
        );
      })}

      {/* Front HC-SR04 Ultrasonic Sensor (mounted forward-facing +X on nose) */}
      <group position={[0.84, 0.35, 0]}>
        <RoundedBox args={[0.03, 0.13, 0.34]} radius={0.008} smoothness={2} material={pcbBlue} castShadow />
        {[-0.092, 0.092].map((uz) => (
          <group key={uz} position={[0.038, 0, uz]} rotation-z={-Math.PI / 2}>
            <mesh material={aluminum} castShadow>
              <cylinderGeometry args={[0.05, 0.05, 0.06, 20]} />
            </mesh>
            <mesh position={[0, 0.031, 0]} material={darkMetal}>
              <cylinderGeometry args={[0.038, 0.038, 0.006, 18]} />
            </mesh>
          </group>
        ))}
        {/* Silver oscillator pill */}
        <mesh position={[0.022, 0.036, 0]} rotation-z={-Math.PI / 2} material={aluminum}>
          <cylinderGeometry args={[0.014, 0.014, 0.018, 12]} />
        </mesh>
      </group>

      {/* Qualcomm Arduino UNO Q PCB + Glowing Blue LED Matrix on Mid Deck */}
      <group position={[0.02, 0.515, 0.04]}>
        <RoundedBox args={[0.56, 0.024, 0.4]} radius={0.008} smoothness={2} material={pcbTeal} castShadow />
        {/* Qualcomm SoC package */}
        <RoundedBox args={[0.14, 0.018, 0.14]} radius={0.004} position={[0.14, 0.018, -0.05]} material={darkMetal} />
        {/* Black pin header strips */}
        {[-0.17, 0.17].map((hz) => (
          <mesh key={hz} position={[-0.02, 0.022, hz]} material={rubber}>
            <boxGeometry args={[0.42, 0.026, 0.032]} />
          </mesh>
        ))}
        {/* USB-C connector shell */}
        <RoundedBox args={[0.065, 0.022, 0.062]} radius={0.005} position={[0.25, 0.018, 0.05]} material={aluminum} />
        {/* Dark LED matrix diffuser plate */}
        <mesh position={[-0.025, 0.015, 0]} material={chassisAcrylic}>
          <boxGeometry args={[0.29, 0.008, 0.2]} />
        </mesh>
        {/* Glowing Blue LED Matrix pixels */}
        {ledMatrixCoords.map(([lx, lz], i) => (
          <mesh key={i} geometry={ledPixelGeo} material={ledBlue} position={[lx, 0.021, lz]} />
        ))}
      </group>

      {/* Red Emergency Stop (E-STOP) Switch on accessible deck corner */}
      <group position={[-0.78, 0.51, 0.42]}>
        <mesh material={darkMetal}>
          <cylinderGeometry args={[0.065, 0.072, 0.026, 16]} />
        </mesh>
        <mesh position={[0, 0.022, 0]} material={wheelYellow}>
          <cylinderGeometry args={[0.056, 0.06, 0.014, 16]} />
        </mesh>
        <mesh position={[0, 0.046, 0]} material={estopRed} castShadow>
          <cylinderGeometry args={[0.048, 0.042, 0.038, 20]} />
        </mesh>
      </group>

      {/* ==================================================================== */}
      {/* 2. SIGNATURE CRIMSON-RED 3D-PRINTED SIDE TRUSS SUPERSTRUCTURE (#C81E24) */}
      {/* ==================================================================== */}
      {[-0.56, 0.56].map((tz) => {
        const inward = tz > 0 ? -1 : 1;
        return (
          <group key={tz} position={[0, 0, tz]}>
            {/* Extruded crimson-red truss side wall with open weight-saving cutouts */}
            <mesh geometry={sideTrussGeo} material={redPla} castShadow receiveShadow />
            {/* Inward bottom mounting flange bolted onto upper acrylic deck */}
            <RoundedBox
              args={[1.26, 0.032, 0.095]}
              radius={0.006}
              position={[-0.3, 0.518, inward * 0.05]}
              material={redPla}
            />
            {/* Bolted bottom drop legs straddling the wheels (rear, slotted middle, front skirt) */}
            <RoundedBox args={[0.1, 0.28, 0.044]} radius={0.008} position={[-0.82, 0.37, 0]} material={redPla} castShadow />
            {/* Middle leg between rear & front wheels with signature slot cutout */}
            <group position={[-0.03, 0.37, 0]}>
              <mesh position={[-0.075, 0, 0]} material={redPla} castShadow>
                <boxGeometry args={[0.042, 0.28, 0.044]} />
              </mesh>
              <mesh position={[0.075, 0, 0]} material={redPla} castShadow>
                <boxGeometry args={[0.042, 0.28, 0.044]} />
              </mesh>
              <mesh position={[0, -0.115, 0]} material={redPla}>
                <boxGeometry args={[0.19, 0.045, 0.044]} />
              </mesh>
            </group>
            {/* Front crimson chassis-side skirt rail extending toward front hood */}
            <RoundedBox args={[0.42, 0.065, 0.044]} radius={0.008} position={[0.56, 0.49, 0]} material={redPla} castShadow />
            {/* External raised circular bosses for horizontal cylindrical crossbars */}
            <mesh position={[0.075, 0.81, -inward * 0.03]} rotation-x={Math.PI / 2} material={redPla}>
              <cylinderGeometry args={[0.046, 0.046, 0.022, 18]} />
            </mesh>
            <mesh position={[-0.76, 1.44, -inward * 0.03]} rotation-x={Math.PI / 2} material={redPla}>
              <cylinderGeometry args={[0.052, 0.052, 0.022, 18]} />
            </mesh>
          </group>
        );
      })}

      {/* Rear lower red cross-plate + horizontal red cylindrical crossbars */}
      <RoundedBox args={[0.048, 0.14, 1.14]} radius={0.01} position={[-0.93, 0.58, 0]} material={redPla} castShadow />
      <mesh position={[0.075, 0.81, 0]} rotation-x={Math.PI / 2} material={redPla} castShadow>
        <cylinderGeometry args={[0.03, 0.03, 1.14, 18]} />
      </mesh>
      <mesh position={[-0.76, 1.44, 0]} rotation-x={Math.PI / 2} material={redPla} castShadow>
        <cylinderGeometry args={[0.03, 0.03, 1.14, 18]} />
      </mesh>

      {/* ==================================================================== */}
      {/* 3 & 4. TWIN 39° PERFORATED ALUMINUM STRUTS + SOARING RED AERIAL LATTICE RACK */}
      {/* ==================================================================== */}
      <group position={[-0.44, 1.365, 0]} rotation-z={RACK_TILT_RAD}>
        {/* Twin Inner Red Guide Sleeve Brackets + Perforated Silver Aluminum Struts */}
        {[-0.46, 0.46].map((sz) => {
          const wallSide = sz > 0 ? 1 : -1;
          return (
            <group key={sz} position={[0, 0, sz]}>
              {/* Straight silver brushed-aluminum flat strut bar */}
              <RoundedBox args={[1.52, 0.028, 0.072]} radius={0.004} smoothness={2} material={aluminum} castShadow />
              {/* Evenly spaced circular perforations along strut centerline */}
              {strutPerfX.map((px, pi) => (
                <mesh key={pi} geometry={perfHoleGeo} material={darkMetal} position={[px, 0, 0]} />
              ))}
              {/* Inner red box guide sleeve bracket clamping strut to truss wall */}
              <group position={[0.34, 0, wallSide * 0.022]}>
                <mesh position={[0, 0.042, 0]} material={redPla} castShadow>
                  <boxGeometry args={[0.32, 0.03, 0.12]} />
                </mesh>
                <mesh position={[0, -0.042, 0]} material={redPla} castShadow>
                  <boxGeometry args={[0.32, 0.03, 0.12]} />
                </mesh>
                <mesh position={[0, 0, -wallSide * 0.056]} material={redPla} castShadow>
                  <boxGeometry args={[0.32, 0.114, 0.024]} />
                </mesh>
                <mesh position={[0, 0, wallSide * 0.056]} material={redPla}>
                  <boxGeometry args={[0.32, 0.114, 0.024]} />
                </mesh>
              </group>
            </group>
          );
        })}

        {/* Soaring Crimson-Red Open-Grid Aerial Lattice Rack (4 spars × 6 cross-rungs = 3×5 grid) */}
        <group position={[0, 0.042, 0]}>
          {/* 4 Longitudinal Red Spars */}
          {latticeSparZ.map((lz, i) => (
            <RoundedBox
              key={i}
              args={[1.78, 0.034, 0.036]}
              radius={0.005}
              smoothness={2}
              position={[-0.695, 0, lz]}
              material={redPla}
              castShadow
            />
          ))}
          {/* 6 Transverse Red Cross-Rungs */}
          {latticeRungX.map((rx, i) => (
            <RoundedBox
              key={i}
              args={[0.038, 0.034, 1.32]}
              radius={0.005}
              smoothness={2}
              position={[rx, 0, 0]}
              material={redPla}
              castShadow
            />
          ))}
          {/* 2 Wide Solid Red Fastener Saddle Plates bolting rack atop twin aluminum struts */}
          {[-0.43, 0.43].map((pz) => (
            <group key={pz} position={[-0.345, -0.004, pz]}>
              <RoundedBox args={[0.37, 0.044, 0.43]} radius={0.006} smoothness={2} material={redPla} castShadow />
              {/* 3 silver fastener bolts clamping each saddle plate to the strut below */}
              {[-0.11, 0, 0.11].map((bx, bi) => (
                <mesh key={bi} position={[bx, 0.025, 0]} material={aluminum}>
                  <cylinderGeometry args={[0.015, 0.015, 0.01, 10]} />
                </mesh>
              ))}
            </group>
          ))}
        </group>
      </group>

      {/* ==================================================================== */}
      {/* 5. VISIBLE REAL INTERNAL ELECTRONICS (POWER BANK, USB-C HUB, CABLES) */}
      {/* ==================================================================== */}

      {/* Beige / Warm-Alabaster Portable USB-C Power Bank tucked inclined in rear bay */}
      <group position={[-0.6, 0.74, 0]} rotation-z={-0.46}>
        <RoundedBox args={[0.56, 0.145, 0.68]} radius={0.048} smoothness={4} material={powerBankBeige} castShadow receiveShadow />
        {/* Regulatory print label panel on upper rear face */}
        <mesh position={[-0.11, 0.074, 0]} material={powerBankLabel}>
          <boxGeometry args={[0.24, 0.004, 0.46]} />
        </mesh>
        {/* Front USB-C port bezel */}
        <mesh position={[0.281, 0, -0.14]} material={darkMetal}>
          <boxGeometry args={[0.012, 0.034, 0.085]} />
        </mesh>
      </group>

      {/* Black Ribbed-Aluminum USB-C Hub on front-right upper deck */}
      <group position={[0.26, 0.61, -0.25]} rotation={[0.08, 0.58, -0.24]}>
        <RoundedBox args={[0.36, 0.056, 0.13]} radius={0.012} smoothness={3} material={darkMetal} castShadow />
        {/* Fine longitudinal anodized aluminum ribs */}
        {[-0.036, -0.012, 0.012, 0.036].map((rz) => (
          <mesh key={rz} position={[0, 0.03, rz]} material={chassisAcrylic}>
            <boxGeometry args={[0.32, 0.007, 0.009]} />
          </mesh>
        ))}
        {/* Strain-relief USB-C connector boot */}
        <RoundedBox args={[0.065, 0.034, 0.046]} radius={0.008} position={[-0.2, 0, 0]} material={rubber} />
      </group>

      {/* Orange braided PD power cable + dark USB cable runs */}
      <mesh geometry={orangeCableGeo} material={orangeCable} castShadow />
      <mesh geometry={webcamCableGeo} material={rubber} />
      <mesh geometry={deckCableGeo} material={rubber} />

      {/* ==================================================================== */}
      {/* 6. FRONT ELEVATED LOGITECH C925e WIDE-BAR WEBCAM (x = +0.66, y = 1.24) */}
      {/* ==================================================================== */}
      <group position={[0.66, 0.5, 0]}>
        {/* Crimson-red front riser pedestal & dark clip column */}
        <RoundedBox args={[0.16, 0.42, 0.34]} radius={0.02} smoothness={3} position={[-0.06, 0.21, 0]} material={darkMetal} castShadow />
        <RoundedBox args={[0.14, 0.28, 0.36]} radius={0.022} smoothness={3} position={[-0.03, 0.52, 0]} material={redPla} castShadow />
        <RoundedBox args={[0.18, 0.11, 0.56]} radius={0.025} smoothness={3} position={[0.0, 0.64, 0]} material={redPla} castShadow />

        {/* Logitech C925e Wide-Bar Camera Head (at world x = +0.66, y = 1.24, facing +X) */}
        <group position={[0.0, 0.74, 0]} rotation-z={-0.13}>
          {/* Matte-charcoal wide pill housing */}
          <RoundedBox args={[0.16, 0.175, 0.78]} radius={0.056} smoothness={5} material={webcamBody} castShadow />
          {/* Dark glossy front glass visor */}
          <RoundedBox args={[0.028, 0.128, 0.7]} radius={0.018} smoothness={3} position={[0.072, 0, 0]} material={glass} />
          {/* Top privacy shutter slider nub */}
          <RoundedBox args={[0.04, 0.018, 0.09]} radius={0.005} position={[0.01, 0.092, 0]} material={darkMetal} />
          {/* Center Carl Zeiss lens bezel & glossy optic */}
          <group position={[0.088, 0, 0]} rotation-z={-Math.PI / 2}>
            <mesh material={darkMetal}>
              <cylinderGeometry args={[0.05, 0.054, 0.024, 24]} />
            </mesh>
            <mesh position={[0, 0.011, 0]} material={glass}>
              <cylinderGeometry args={[0.036, 0.036, 0.008, 24]} />
            </mesh>
          </group>
          {/* Left & right dual-mic acoustic strips */}
          {[-0.22, 0.22].map((mz) => (
            <mesh key={mz} position={[0.086, 0, mz]} material={darkMetal}>
              <boxGeometry args={[0.008, 0.052, 0.14]} />
            </mesh>
          ))}
          {/* Glowing Emerald-Green Status LED (#1EFF6A) */}
          <mesh position={[0.089, 0.006, 0.125]}>
            <boxGeometry args={[0.01, 0.022, 0.036]} />
            <meshStandardMaterial ref={greenLedRef} color="#1EFF6A" emissive="#1EFF6A" emissiveIntensity={3.0} toneMapped={false} />
          </mesh>
        </group>
      </group>

      {/* ==================================================================== */}
      {/* 7. SIGNATURE FRONT BRIGHT YELLOW WOVEN FIRE BLANKET CANOPY (#F6DF34) */}
      {/* ==================================================================== */}
      <group ref={canopy} position={[0.78, 0.445, 0]}>
        {/* Forward dark skeletal hood frame underneath the draped yellow blanket */}
        <group position={[0, 0.035, 0]}>
          {[-0.5, 0.5].map((fz) => (
            <group key={fz}>
              <RoundedBox args={[0.86, 0.028, 0.03]} radius={0.006} position={[0.42, 0, fz]} material={darkMetal} />
              <RoundedBox
                args={[0.28, 0.026, 0.028]}
                radius={0.006}
                position={[0.1, -0.09, fz]}
                rotation-z={0.68}
                material={darkMetal}
              />
            </group>
          ))}
          <RoundedBox args={[0.032, 0.028, 1.04]} radius={0.006} position={[0.84, 0, 0]} material={darkMetal} />
          <RoundedBox args={[0.032, 0.028, 1.04]} radius={0.006} position={[0.04, 0, 0]} material={darkMetal} />
        </group>

        {/* Draped Vibrant Safety-Yellow Woven Fire Blanket with cascading folded front apron */}
        <mesh geometry={blanketGeo} material={blanketYellow} castShadow receiveShadow />
      </group>
    </group>
  );
}

/** The story's pan fire, smothered cleanly under PyroBot's front bright-yellow fire blanket canopy. */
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
    const fire = ss(0.02, 0.1, p) * (1 - ss(0.62, 0.73, p));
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
    camera.position.set(lx + (k > 1 ? 0.3 : 0), 2.5 * Math.sqrt(k), 8.1 * k);
    camera.lookAt(lx, ly, lz);
    invalidate();
  }, [camera, size, lx, ly, lz, invalidate]);
  return null;
}
