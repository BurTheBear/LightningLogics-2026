import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { loadFinalParts, kitOnCar, carEnvelope, PART_COLOR, type FinalPart } from '../lib/finalDesign';
import {
  FireSweepSim,
  buildCollidersFromParts,
  CLOTH_N,
  CANDLE_R,
  CANDLE_H,
  SMOTHER_S,
  TARGET_STANDOFF_M,
  MAX_SIM_TIME,
  type SweepMode,
  type SweepTelemetry,
} from '../lib/fireSweepPhysics';
import { Studio } from '../three/Studio';
import { Spinner, SourceBadge } from '../components/ui';

type CameraPresetId = 'hero' | 'side' | 'front' | 'top';

interface CameraPreset {
  id: CameraPresetId;
  label: string;
  position: [number, number, number];
  lookAt: [number, number, number];
}

const CAMERA_PRESETS: readonly CameraPreset[] = [
  { id: 'hero', label: '3/4 Hero', position: [0.22, 0.36, 0.72], lookAt: [0.34, 0.09, 0] },
  { id: 'side', label: 'Side', position: [0.34, 0.19, 0.82], lookAt: [0.34, 0.09, 0] },
  { id: 'front', label: 'Front', position: [1.05, 0.24, 0.12], lookAt: [0.36, 0.09, 0] },
  { id: 'top', label: 'Top', position: [0.34, 0.92, 0.02], lookAt: [0.34, 0.06, 0] },
];

const DEFAULT_CANDLE_X = 0.48;
const FT_PER_M = 3.28084;

type OrbitControlsLike = { target: THREE.Vector3; update: () => void };

/** Procedural woven yellow fiberglass canvas texture (matches PyroBot AEGIS-DRAG blanket). */
function createFiberglassTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#e4be3c';
  ctx.fillRect(0, 0, 128, 128);

  // Subtle woven twill crosshatch yarns
  for (let y = 0; y < 128; y += 8) {
    for (let x = 0; x < 128; x += 8) {
      const alt = ((x + y) / 8) % 2 === 0;
      ctx.fillStyle = alt ? 'rgba(255, 240, 170, 0.22)' : 'rgba(138, 104, 18, 0.18)';
      ctx.fillRect(x, y, 6, 3);
      ctx.fillStyle = alt ? 'rgba(138, 104, 18, 0.14)' : 'rgba(255, 242, 185, 0.20)';
      ctx.fillRect(x + 2, y + 4, 3, 4);
    }
  }
  ctx.strokeStyle = 'rgba(120, 88, 14, 0.16)';
  ctx.lineWidth = 1;
  for (let i = 0; i < 128; i += 8) {
    ctx.beginPath(); ctx.moveTo(i + 0.5, 0); ctx.lineTo(i + 0.5, 128); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, i + 0.5); ctx.lineTo(128, i + 0.5); ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 6);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function CameraController({ preset, version }: { preset: CameraPreset; version: number }) {
  const camera = useThree((s) => s.camera);
  const controls = useThree((s) => s.controls) as unknown as OrbitControlsLike | null;
  const anim = useRef(false);
  const goalPos = useRef(new THREE.Vector3(...preset.position));
  const goalTarget = useRef(new THREE.Vector3(...preset.lookAt));

  useEffect(() => {
    goalPos.current.set(...preset.position);
    goalTarget.current.set(...preset.lookAt);
    anim.current = true;
  }, [preset, version]);

  useFrame((_, delta) => {
    if (!anim.current) return;
    const alpha = 1 - Math.exp(-Math.min(delta, 0.05) * 9);
    camera.position.lerp(goalPos.current, alpha);
    if (controls) {
      controls.target.lerp(goalTarget.current, alpha);
      controls.update();
    } else {
      camera.lookAt(goalTarget.current);
    }
    if (camera.position.distanceTo(goalPos.current) < 0.004) {
      camera.position.copy(goalPos.current);
      if (controls) {
        controls.target.copy(goalTarget.current);
        controls.update();
      }
      anim.current = false;
    }
  });

  return null;
}

const SMOKE_PUFFS = 6;

function Scene({
  parts,
  sim,
  running,
  cameraPreset,
  cameraVersion,
  onTelemetry,
}: {
  parts: FinalPart[];
  sim: React.MutableRefObject<FireSweepSim>;
  running: boolean;
  cameraPreset: CameraPreset;
  cameraVersion: number;
  onTelemetry: (tel: SweepTelemetry) => void;
}) {
  const car = useRef<THREE.Group>(null);
  const flameOuter = useRef<THREE.Mesh>(null);
  const flameInner = useRef<THREE.Mesh>(null);
  const flameLight = useRef<THREE.PointLight>(null);
  const smokeGroup = useRef<THREE.Group>(null);
  const lastHudEmit = useRef(0);
  const lastHudKey = useRef('');

  const kitGeo = useMemo(
    () =>
      parts.map((p) => {
        const m = kitOnCar([p]);
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.BufferAttribute(m.positions, 3));
        g.setIndex(new THREE.BufferAttribute(m.indices, 1));
        const ng = g.toNonIndexed();
        ng.computeVertexNormals();
        return ng;
      }),
    [parts],
  );

  const carGeo = useMemo(() => {
    const m = carEnvelope();
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(m.positions, 3));
    g.setIndex(new THREE.BufferAttribute(m.indices, 1));
    const ng = g.toNonIndexed();
    ng.computeVertexNormals();
    return ng;
  }, []);

  const cloth = useMemo(() => {
    const g = new THREE.BufferGeometry();
    const n1 = CLOTH_N + 1;
    const idx: number[] = [];
    const uvs = new Float32Array(n1 * n1 * 2);
    for (let j = 0; j < n1; j++) {
      for (let i = 0; i < n1; i++) {
        const v = (j * n1 + i) * 2;
        uvs[v] = i / CLOTH_N;
        uvs[v + 1] = j / CLOTH_N;
      }
    }
    for (let j = 0; j < CLOTH_N; j++) {
      for (let i = 0; i < CLOTH_N; i++) {
        const a = j * n1 + i;
        idx.push(a, a + n1, a + 1, a + 1, a + n1, a + n1 + 1);
      }
    }
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n1 * n1 * 3), 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    g.setIndex(idx);
    return g;
  }, []);

  const clothTex = useMemo(() => createFiberglassTexture(), []);

  useEffect(
    () => () => {
      cloth.dispose();
      clothTex?.dispose();
      carGeo.dispose();
      kitGeo.forEach((g) => g.dispose());
    },
    [cloth, clothTex, carGeo, kitGeo],
  );

  useFrame((state, delta) => {
    const s = sim.current;
    const pausedGlobally =
      (typeof document !== 'undefined' && document.hidden) ||
      Boolean((window as unknown as { __pyroSimPaused?: boolean }).__pyroSimPaused);

    if (running && !pausedGlobally && s.t < MAX_SIM_TIME) {
      s.advance(delta);
    }

    const attr = cloth.getAttribute('position') as THREE.BufferAttribute;
    s.copyPositionsTo(attr.array as Float32Array);
    attr.needsUpdate = true;
    cloth.computeVertexNormals();

    if (car.current) car.current.position.x = s.carX;

    const tel = s.getTelemetry();
    const now = state.clock.elapsedTime;
    const flicker = 1 + 0.09 * Math.sin(now * 24) + 0.05 * Math.cos(now * 39);
    const inten = tel.flameIntensity;

    if (flameOuter.current) {
      flameOuter.current.visible = inten > 0.01;
      flameOuter.current.scale.set(
        Math.max(inten, 0.01) * (0.95 + 0.07 * Math.sin(now * 31)),
        Math.max(inten, 0.01) * flicker,
        Math.max(inten, 0.01) * (0.95 + 0.07 * Math.cos(now * 27)),
      );
    }
    if (flameInner.current) {
      flameInner.current.visible = inten > 0.05;
      flameInner.current.scale.setScalar(Math.max(inten, 0.01) * (0.92 + 0.08 * flicker));
    }
    if (flameLight.current) {
      flameLight.current.intensity = inten > 0.01 ? 1.45 * inten * flicker : 0;
    }

    // Subtle rising smoke wisps right after smothering
    if (smokeGroup.current) {
      const afterOut = tel.outAt !== null ? s.t - tel.outAt : -1;
      const showSmoke = afterOut >= 0 && afterOut < 4.5;
      smokeGroup.current.visible = showSmoke;
      if (showSmoke) {
        for (let i = 0; i < smokeGroup.current.children.length; i++) {
          const puff = smokeGroup.current.children[i] as THREE.Mesh;
          const phase = ((afterOut * 0.55 + i / SMOKE_PUFFS) % 1);
          const fade = Math.max(0, 1 - afterOut / 4.5) * Math.sin(phase * Math.PI);
          puff.position.set(
            Math.sin(now * 1.8 + i * 2.1) * 0.012 * phase,
            0.014 + phase * 0.11,
            Math.cos(now * 1.5 + i * 1.7) * 0.012 * phase,
          );
          const sc = 0.6 + phase * 1.7;
          puff.scale.setScalar(sc);
          const mat = puff.material as THREE.MeshStandardMaterial;
          mat.opacity = 0.28 * fade;
        }
      }
    }

    // Throttle React HUD updates to 10 Hz and only emit when displayed values change
    if (now - lastHudEmit.current >= 0.1) {
      lastHudEmit.current = now;
      const key = `${tel.t.toFixed(1)}|${tel.cameraToFireM.toFixed(3)}|${tel.covered.toFixed(2)}|${tel.outAt?.toFixed(2) ?? ''}|${tel.phase}|${tel.maxPenetrationMm.toFixed(2)}|${tel.mode}`;
      if (key !== lastHudKey.current) {
        lastHudKey.current = key;
        onTelemetry(tel);
      }
    }
  });

  const cx = sim.current.candleX;
  const standoffX = cx - TARGET_STANDOFF_M;

  return (
    <>
      <CameraController preset={cameraPreset} version={cameraVersion} />

      <group ref={car}>
        <mesh geometry={carGeo} castShadow receiveShadow>
          <meshStandardMaterial color="#343942" roughness={0.68} metalness={0.18} />
        </mesh>
        {parts.map((p, i) => (
          <mesh key={p.file} geometry={kitGeo[i]} castShadow receiveShadow>
            <meshStandardMaterial color={PART_COLOR[p.color]} roughness={0.55} metalness={0.08} />
          </mesh>
        ))}
      </group>

      {/* Yellow woven fiberglass fire blanket (AEGIS-DRAG) */}
      <mesh geometry={cloth} castShadow receiveShadow>
        <meshStandardMaterial
          color="#e4be3c"
          map={clothTex ?? undefined}
          roughness={0.85}
          metalness={0.03}
          side={THREE.DoubleSide}
        />
      </mesh>

      {/* Target 0.25 ft (7.62 cm) camera-to-fire floor reference marker */}
      <mesh position={[standoffX, 0.0012, 0]} rotation-x={-Math.PI / 2}>
        <planeGeometry args={[0.004, 0.28]} />
        <meshBasicMaterial color="#43d08a" transparent opacity={0.45} />
      </mesh>

      {/* Pillar candle + wick + animated multi-layer flame + smoke wisps */}
      <group position={[cx, 0, 0]}>
        <mesh position={[0, CANDLE_H / 2, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[CANDLE_R, CANDLE_R, CANDLE_H, 28]} />
          <meshStandardMaterial color="#f5efe0" roughness={0.58} />
        </mesh>
        {/* Wick */}
        <mesh position={[0, CANDLE_H + 0.004, 0]}>
          <cylinderGeometry args={[0.0012, 0.0012, 0.008, 8]} />
          <meshStandardMaterial color="#231f1c" roughness={0.95} />
        </mesh>
        {/* Outer orange teardrop flame */}
        <mesh ref={flameOuter} position={[0, CANDLE_H + 0.017, 0]}>
          <coneGeometry args={[0.0085, 0.028, 16]} />
          <meshBasicMaterial color="#ff7a1a" toneMapped={false} transparent opacity={0.92} />
        </mesh>
        {/* Inner bright yellow-white core */}
        <mesh ref={flameInner} position={[0, CANDLE_H + 0.013, 0]}>
          <sphereGeometry args={[0.0052, 14, 14]} />
          <meshBasicMaterial color="#fff3b0" toneMapped={false} />
        </mesh>
        <pointLight ref={flameLight} position={[0, CANDLE_H + 0.03, 0]} color="#ff9d3b" distance={0.75} decay={2} intensity={1.45} />

        {/* Rising smoke wisps after flame goes out */}
        <group ref={smokeGroup} position={[0, CANDLE_H, 0]} visible={false}>
          {Array.from({ length: SMOKE_PUFFS }, (_, i) => (
            <mesh key={i}>
              <sphereGeometry args={[0.009, 10, 10]} />
              <meshStandardMaterial color="#b9c0cc" transparent opacity={0} depthWrite={false} roughness={1} />
            </mesh>
          ))}
        </group>
      </group>
    </>
  );
}

export function FireSweepView() {
  const [parts, setParts] = useState<FinalPart[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [speed, setSpeed] = useState(0.25);
  const [mode, setMode] = useState<SweepMode>('drag');
  const [autoPlay, setAutoPlay] = useState(true);
  const [running, setRunning] = useState(true);
  const [cameraId, setCameraId] = useState<CameraPresetId>('hero');
  const [cameraVersion, setCameraVersion] = useState(0);

  const collidersRef = useRef(buildCollidersFromParts(null));
  const sim = useRef(new FireSweepSim({ candleX: DEFAULT_CANDLE_X, speed: 0.25, mode: 'drag' }));
  const [tel, setTel] = useState<SweepTelemetry>(() => sim.current.getTelemetry());

  useEffect(() => {
    loadFinalParts().then(
      (loaded) => {
        collidersRef.current = buildCollidersFromParts(loaded);
        sim.current = new FireSweepSim({
          candleX: DEFAULT_CANDLE_X,
          speed,
          mode,
          colliders: collidersRef.current,
        });
        setTel(sim.current.getTelemetry());
        setParts(loaded);
        setRunning(autoPlay);
      },
      (e: unknown) => setErr(e instanceof Error ? e.message : String(e)),
    );
    // Load CAD STL parts once on mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const reset = (nextSpeed = speed, nextMode = mode, startRunning = false) => {
    sim.current = new FireSweepSim({
      candleX: DEFAULT_CANDLE_X,
      speed: nextSpeed,
      mode: nextMode,
      colliders: collidersRef.current,
    });
    setTel(sim.current.getTelemetry());
    setRunning(startRunning);
  };

  const out = tel.outAt !== null;
  const clipZero = tel.peakPenetrationMm < 0.05;
  const camFt = tel.cameraToFireM * FT_PER_M;
  const camCm = tel.cameraToFireM * 100;
  const atTargetStandoff = Math.abs(tel.cameraToFireM - TARGET_STANDOFF_M) < 0.01;
  const coverPct = Math.min(100, (tel.covered / SMOTHER_S) * 100);
  const activePreset = CAMERA_PRESETS.find((p) => p.id === cameraId) ?? CAMERA_PRESETS[0]!;

  return (
    <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 overflow-y-auto lg:grid-cols-[minmax(0,1fr)_340px] lg:overflow-hidden">
      <div className="relative h-[440px] overflow-hidden rounded-2xl border border-line bg-graphite lg:h-auto">
        {parts ? (
          <Studio target={null} distanceMarks={false} initial={activePreset.position} lookAt={activePreset.lookAt}>
            <Scene
              parts={parts}
              sim={sim}
              running={running}
              cameraPreset={activePreset}
              cameraVersion={cameraVersion}
              onTelemetry={setTel}
            />
          </Studio>
        ) : (
          <div className="flex h-full items-center justify-center text-[13px] text-mute">{err ?? <Spinner />}</div>
        )}

        {/* Top-left live status + Robot Clipping badge */}
        <div className="pointer-events-none absolute left-3 top-3 flex flex-wrap items-center gap-2">
          <div
            className={`rounded-xl border px-3 py-1.5 text-[12.5px] font-medium backdrop-blur-sm ${
              out
                ? 'border-good/40 bg-good/20 text-good'
                : tel.covered > 0
                  ? 'border-warn/40 bg-warn/20 text-warn'
                  : 'border-accent/40 bg-accent/20 text-accent'
            }`}
          >
            {out
              ? `Flame extinguished at ${tel.outAt!.toFixed(2)} s`
              : tel.covered > 0
                ? `Smothering wick (${coverPct.toFixed(0)}%)`
                : 'Flame burning'}
          </div>
          <div
            className={`num rounded-xl border px-2.5 py-1.5 text-[11.5px] font-medium backdrop-blur-sm ${
              clipZero
                ? 'border-good/40 bg-panel/85 text-good'
                : 'border-bad/40 bg-bad/20 text-bad'
            }`}
          >
            Robot Clipping: {tel.peakPenetrationMm.toFixed(1)} mm
          </div>
        </div>

        {/* Bottom-left camera preset bar */}
        <div className="absolute bottom-3 left-3 flex items-center gap-1 rounded-xl border border-line bg-panel/90 p-1 backdrop-blur-sm">
          {CAMERA_PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => {
                setCameraId(p.id);
                setCameraVersion((v) => v + 1);
              }}
              className={`rounded-lg px-2.5 py-1 text-[11px] font-medium transition ${
                cameraId === p.id
                  ? 'bg-accent text-[#160a04]'
                  : 'text-mute hover:bg-panel2 hover:text-ink'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      {/* Right controls & live physics telemetry */}
      <div className="flex flex-col gap-3 overflow-y-auto">
        <div className="rounded-2xl border border-line bg-panel p-4">
          <div className="flex items-center justify-between gap-2">
            <div className="text-[13.5px] font-semibold">Fire Sweep · PyroBot XPBD</div>
            <button
              type="button"
              onClick={() => setAutoPlay((v) => !v)}
              className={`rounded-md border px-2 py-0.5 text-[10.5px] font-medium transition ${
                autoPlay
                  ? 'border-accent/50 bg-accent/15 text-accent'
                  : 'border-line text-mute hover:text-ink'
              }`}
            >
              Auto-play: {autoPlay ? 'ON' : 'OFF'}
            </button>
          </div>
          <p className="mt-1.5 text-[11.5px] leading-relaxed text-mute">
            Woven fiberglass blanket draped strictly ahead of the webcam mast with continuous CAD-box, fork-prong, floor, and candle collision.
          </p>

          {/* Deployment Mode Switcher */}
          <div className="mt-3">
            <div className="mb-1 text-[10.5px] uppercase tracking-wider text-dim">Deployment Mode</div>
            <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-line bg-panel2 p-1">
              <button
                type="button"
                onClick={() => {
                  setMode('drag');
                  reset(speed, 'drag', autoPlay);
                }}
                className={`rounded-lg px-2 py-1.5 text-[11.5px] font-medium transition ${
                  mode === 'drag' ? 'bg-accent text-[#160a04]' : 'text-mute hover:text-ink'
                }`}
              >
                Passive AEGIS-DRAG
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('release');
                  reset(speed, 'release', autoPlay);
                }}
                className={`rounded-lg px-2 py-1.5 text-[11.5px] font-medium transition ${
                  mode === 'release' ? 'bg-accent text-[#160a04]' : 'text-mute hover:text-ink'
                }`}
              >
                Fork Tip Release
              </button>
            </div>
          </div>

          {/* Drive Speed Slider */}
          <label className="mt-3 block text-[11px] text-mute">
            Drive speed <span className="num float-right text-ink">{speed.toFixed(2)} m/s</span>
            <input
              type="range"
              min={0.05}
              max={0.60}
              step={0.01}
              value={speed}
              onChange={(e) => {
                const v = +e.target.value;
                setSpeed(v);
                reset(v, mode, autoPlay);
              }}
              className="mt-1 w-full accent-[#ff6a2b]"
            />
          </label>

          {/* Transport Controls */}
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              className="btn btn-accent flex-1 justify-center"
              onClick={() => {
                if (!running && (out || tel.t >= MAX_SIM_TIME)) {
                  reset(speed, mode, true);
                } else {
                  setRunning((r) => !r);
                }
              }}
            >
              {running ? 'Pause' : tel.t > 0 && !out ? 'Resume' : 'Run'}
            </button>
            <button type="button" className="btn" onClick={() => reset(speed, mode, false)}>
              Reset
            </button>
          </div>
        </div>

        {/* Live Telemetry Grid */}
        <div className="grid grid-cols-2 gap-2 text-[12px]">
          <Stat k="Sim Time" v={`${tel.t.toFixed(2)} s`} sub={tel.phase} />
          <Stat
            k="Camera → Fire"
            v={`${camFt.toFixed(2)} ft`}
            sub={`${camCm.toFixed(1)} cm · target 0.25 ft (7.62 cm)`}
            highlight={atTargetStandoff}
          />
          <div className="col-span-2 rounded-xl border border-line bg-panel px-3 py-2">
            <div className="flex items-center justify-between text-[10.5px] text-dim">
              <span>Wick Covered Progress</span>
              <span className="num text-ink">
                {tel.covered.toFixed(2)} / {SMOTHER_S.toFixed(1)} s
              </span>
            </div>
            <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-panel2">
              <div
                className={`h-full rounded-full transition-all duration-100 ${out ? 'bg-good' : 'bg-accent'}`}
                style={{ width: `${coverPct}%` }}
              />
            </div>
          </div>
          <Stat
            k="Robot Clipping"
            v={`${tel.peakPenetrationMm.toFixed(1)} mm`}
            sub={clipZero ? 'Zero CAD penetration' : 'Penetration detected'}
            highlight={clipZero}
          />
          <Stat
            k="Flame State"
            v={out ? 'Extinguished' : 'Burning'}
            sub={out ? `Out at ${tel.outAt!.toFixed(2)} s` : `Coverage ${(tel.clothCoverageAtFlame * 100).toFixed(0)}%`}
            highlight={out}
          />
        </div>

        <div className="rounded-2xl border border-line bg-panel p-3 text-[10.5px] leading-snug text-dim">
          <div className="mb-1 flex items-center justify-between">
            <SourceBadge source="simulated" />
            <span className="num text-[10px] text-mute">XPBD 240 Hz · 17×17 cloth</span>
          </div>
          Woven yellow fiberglass blanket (450 gsm, 289 particles) with structural, shear &amp; bending XPBD constraints, aerodynamic drag, and continuous swept collision against all 13 exact CAD robot AABBs, the Ø40 × 70 mm candle, and the floor. Pauses automatically when hidden to keep CPU/GPU usage &le; 70%.
        </div>
      </div>
    </div>
  );
}

function Stat({
  k,
  v,
  sub,
  highlight,
}: {
  k: string;
  v: string;
  sub?: string;
  highlight?: boolean;
}) {
  return (
    <div className="rounded-xl border border-line bg-panel px-3 py-2">
      <div className="text-[10.5px] text-dim">{k}</div>
      <div className={`num text-[14px] ${highlight ? 'text-good' : 'text-ink'}`}>{v}</div>
      {sub && <div className="mt-0.5 truncate text-[10px] text-mute" title={sub}>{sub}</div>}
    </div>
  );
}

