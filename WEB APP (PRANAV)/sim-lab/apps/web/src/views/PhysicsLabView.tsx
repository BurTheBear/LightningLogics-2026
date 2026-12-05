import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { MATERIALS, type DesignFile, type MaterialName } from '@lab/schema';
import {
  AIR, DRAG_SHAPES, airDensity, boxMesh, mergeMeshes, dragForce, optimalAngle, projectedArea, reynolds, terminalVelocity, trajectory, transformMesh, aeroProfile,
  type Mesh, type ValidationResult, type SimResult,
} from '@lab/sim';
import { selectedDesign, useLab } from '../lib/store';
import { useResult } from '../lib/hooks';
import { simulateDesign, validateInWorker } from '../lib/simPool';
import { analyseCad, armLengthOf, centred, loadCadFile, loadSample, SAMPLE_CAD, scaled, toArmFrame, UNITS, type CadAsset, type Unit } from '../lib/cad';
import { WindTunnel } from '../three/WindTunnel';
import { Studio } from '../three/Studio';
import { Panel, LineChart, SourceBadge, Spinner, ErrorBox, Empty, Bars } from '../components/ui';
import { channelAt } from '../three/trace';
import { loadFinalParts, carEnvelope, kitOnCar, carStability, combinedKitMass, CAR, type FinalPart } from '../lib/finalDesign';

type Sub = 'aero' | 'validation' | 'cad';

export function PhysicsLabView() {
  const [sub, setSub] = useState<Sub>('aero');
  const [tunnelCad, setTunnelCad] = useState<string | null>(null);
  return (
    <div className="flex h-full min-h-0 flex-col gap-3">
      <div className="flex items-center gap-2">
        <div className="flex rounded-lg border border-line p-0.5">
          {([['aero', 'Aerodynamics & wind tunnel'], ['validation', 'Physics validation suite'], ['cad', 'Your CAD parts']] as const).map(([k, l]) => (
            <button key={k} onClick={() => setSub(k)} className={`rounded-md px-3 py-1 text-[12px] ${sub === k ? 'bg-panel2 text-ink' : 'text-mute'}`}>
              {l}
            </button>
          ))}
        </div>
      </div>
      {sub === 'aero' && <AeroLab cadId={tunnelCad} setCadId={setTunnelCad} />}
      {sub === 'validation' && <ValidationLab />}
      {sub === 'cad' && <CadLab onTunnel={(id) => { setTunnelCad(id); setSub('aero'); }} />}
    </div>
  );
}

// ================================================================ aerodynamics

interface LaunchState { speed: number; angle: number; height: number; mass: number }

function launchFrom(design: DesignFile, r: SimResult | null): LaunchState {
  const mass = design.params.payloadMass ?? 0.35;
  if (!r || !Number.isFinite(r.metrics.launchSpeed)) return { speed: 5, angle: 0.75, height: 0.35, mass };
  const rel = r.events.find((e) => e.kind === 'payload-release');
  const h = rel && r.trace ? channelAt(r.trace, 'payY', rel.t) : 0.35;
  return { speed: r.metrics.launchSpeed!, angle: r.metrics.launchAngle!, height: Number.isFinite(h) ? h : 0.35, mass };
}

const ATTITUDES: Record<string, { label: string; euler: [number, number, number] }> = {
  face: { label: 'Face-on (flat side into wind)', euler: [0, 0, Math.PI / 2] },
  edge: { label: 'Edge-on', euler: [0, 0, 0] },
  tumble: { label: 'Tumbling (orientation-averaged)', euler: [0.6, 0.4, 0.9] },
  head: { label: 'Head-on (driving forward)', euler: [0, 0, 0] },
  side: { label: 'Side-on (crosswind)', euler: [0, Math.PI / 2, 0] },
};
const CAR_BODIES = ['carkitblanket', 'carkit', 'kit', 'car'];

function AeroLab({ cadId, setCadId }: { cadId: string | null; setCadId: (id: string | null) => void }) {
  useLab((s) => s.selectedId);
  const design = selectedDesign();
  const { result } = useResult(design.id);
  const cad = useLab((s) => s.cad);
  const bump = useLab((s) => s.bumpTests);
  const launch = launchFrom(design, result);
  const S = design.params.blanketSize ?? 0.406;
  const fold = S / 4;
  const [body, setBody] = useState<string>(cadId ? `cad:${cadId}` : 'carkit');
  const [kit, setKit] = useState<FinalPart[] | null>(null);
  useEffect(() => { void loadFinalParts().then(setKit).catch(() => undefined); }, []);
  const [carMass, setCarMass] = useState(0.9);
  const [carCogH, setCarCogH] = useState(0.04);
  const isCar = CAR_BODIES.includes(body);
  useEffect(() => { if (cadId) setBody(`cad:${cadId}`); }, [cadId]);
  const [attitude, setAttitude] = useState<keyof typeof ATTITUDES>(cadId ? 'face' : 'head');
  const [speed, setSpeed] = useState<number | null>(cadId ? null : 2);
  const [altitude, setAltitude] = useState(0);
  const [cdChoice, setCdChoice] = useState<string>('auto');
  const [cdCustom, setCdCustom] = useState(1.05);

  const bodyInfo = useMemo(() => {
    if (body.startsWith('cad:')) {
      const a = cad.find((c) => `cad:${c.id}` === body);
      if (a) {
        const an = analyseCad(a);
        return { mesh: scaled(a.mesh, UNITS[a.unit]), label: a.name, mass: an.mass, cdAuto: an.aero.cdGuess, cdReason: an.aero.cdGuessReason };
      }
    }
    if (isCar) {
      const kitMass = kit ? combinedKitMass(kit) : 0;
      const cdReason = 'Assumption: open-frame bluff ground vehicle (box-like bodies 0.8–1.2).';
      if (body === 'car' || !kit) return { mesh: carEnvelope(), label: 'Freenove FNK0041 car (envelope)', mass: carMass, cdAuto: 1.0, cdReason };
      if (body === 'kit') return { mesh: kitOnCar(kit), label: 'Pyro Bot kit', mass: kitMass, cdAuto: 1.1, cdReason: 'Assumption: open lattice of bluff members (Cd ≈ 1.1).' };
      if (body === 'carkitblanket') {
        // blanket gathered on a rod across the fork tips, hanging to the floor (16 × 16 in)
        const hang = transformMesh(boxMesh(0.008, CAR.kitFeet + 0.047, 0.2), [0.294, (CAR.kitFeet + 0.047) / 2, 0], [0, 0, 0, 1]);
        const floor = transformMesh(boxMesh(0.406 - (CAR.kitFeet + 0.047), 0.006, 0.406), [0.298 + (0.406 - CAR.kitFeet - 0.047) / 2, 0.003, 0], [0, 0, 0, 1]);
        return { mesh: mergeMeshes([carEnvelope(), kitOnCar(kit), hang, floor]), label: 'Car + kit + blanket', mass: carMass + kitMass + launch.mass, cdAuto: 1.1, cdReason: 'Assumption: open-frame bluff vehicle with a hanging cloth panel (≈1.1).' };
      }
      return { mesh: mergeMeshes([carEnvelope(), kitOnCar(kit)]), label: 'Car + Pyro Bot kit', mass: carMass + kitMass, cdAuto: 1.05, cdReason };
    }
    if (body === 'open') return { mesh: boxMesh(S, 0.0015, S), label: 'Opened blanket', mass: launch.mass, cdAuto: 1.3, cdReason: 'Open porous cloth: parachute-canopy range (Cd 0.75–1.4).' };
    return { mesh: boxMesh(fold, 0.048, fold), label: 'Folded blanket (4×4, 16 layers)', mass: launch.mass, cdAuto: design.params.payloadCd ?? 1.05, cdReason: 'Design parameter "payloadCd" (bluff folded bundle).' };
  }, [body, cad, S, fold, launch.mass, design.params.payloadCd, isCar, kit, carMass]);

  const att = ATTITUDES[attitude]!;
  const area = useMemo(() => {
    if (attitude === 'tumble') {
      const p = aeroProfile(bodyInfo.mesh, 100);
      return p.wetted / 4; // Cauchy: mean projected area of a convex body = surface / 4
    }
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(...att.euler));
    const m = transformMesh(bodyInfo.mesh, [0, 0, 0], [q.x, q.y, q.z, q.w]);
    return projectedArea(m, [1, 0, 0]);
  }, [bodyInfo, attitude, att.euler]);
  const cd = cdChoice === 'auto' ? bodyInfo.cdAuto : cdChoice === 'custom' ? cdCustom : DRAG_SHAPES.find((d) => d.id === cdChoice)?.cd ?? 1;
  const rho = airDensity(altitude, 20);
  const U = speed ?? Math.max(0.5, +launch.speed.toFixed(1));
  const L = Math.sqrt(area);
  const drag = dragForce(U, cd, area, rho);
  const vt = terminalVelocity(bodyInfo.mass, cd, area, rho);
  const Re = reynolds(U, L, rho, AIR.mu);

  // drag vs speed
  const speeds = Array.from({ length: 60 }, (_, i) => (i / 59) * 15);
  // reduced-order flight study from the simulated launch state
  const flights = useMemo(() => {
    const base = { speed: launch.speed, angle: launch.angle, height: launch.height, mass: bodyInfo.mass, cd, area, rho };
    return [
      { name: 'vacuum', ...trajectory({ ...base, cd: 0 }), color: '#5b626d', dashed: true },
      { name: 'still air', ...trajectory(base), color: '#ff6a2b', dashed: false },
      { name: '3 m/s headwind', ...trajectory({ ...base, wind: { x: -3, z: 0 } }), color: '#6cb6ff', dashed: false },
      { name: '3 m/s tailwind', ...trajectory({ ...base, wind: { x: 3, z: 0 } }), color: '#43d08a', dashed: false },
      { name: '2 m/s crosswind', ...trajectory({ ...base, wind: { x: 0, z: 2 } }), color: '#b69cff', dashed: false },
    ];
  }, [launch.speed, launch.angle, launch.height, bodyInfo.mass, cd, area, rho]);
  const best = useMemo(() => optimalAngle({ speed: launch.speed, height: launch.height, mass: bodyInfo.mass, cd, area, rho }), [launch.speed, launch.height, bodyInfo.mass, cd, area, rho]);

  // full-physics sweep (Rapier + cloth), runs in workers
  const [sweep, setSweep] = useState<{ wind: number; lateral: number; altitude: number; range: number; side: number; coverage: number }[] | null>(null);
  const [sweeping, setSweeping] = useState(false);
  const [sweepErr, setSweepErr] = useState<string | null>(null);
  const runSweep = async () => {
    setSweeping(true);
    setSweepErr(null);
    setSweep([]);
    const cases = [
      ...[-4, -2, 0, 2, 4].map((w) => ({ wind: w, lateral: 0, altitude: 0 })),
      { wind: 0, lateral: 2, altitude: 0 },
      { wind: 0, lateral: 0, altitude: 1600 },
      { wind: 0, lateral: 0, altitude: 3500 },
    ];
    try {
      const meshes = useLab.getState().meshes;
      await Promise.all(
        cases.map(async (c) => {
          const r = await simulateDesign(design, { payloadModel: 'cloth', record: false }, meshes, { wind: [c.wind, 0, c.lateral], airDensity: airDensity(c.altitude, 20) });
          setSweep((s) => [...(s ?? []), { ...c, range: r.metrics.range ?? NaN, side: r.metrics.lateral ?? NaN, coverage: r.metrics.coverage ?? NaN }]);
        }),
      );
      bump(cases.length);
    } catch (e) {
      setSweepErr(e instanceof Error ? e.message : String(e));
    } finally {
      setSweeping(false);
    }
  };
  useEffect(() => {
    setSweep(null);
  }, [design.id]);

  return (
    <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 overflow-y-auto lg:grid-cols-[minmax(0,1fr)_420px] lg:overflow-hidden">
      <div className="flex min-h-0 flex-col gap-3 overflow-y-auto [&>*]:shrink-0">
        <div className="relative h-[380px] overflow-hidden rounded-2xl border border-line">
          <WindTunnel mesh={bodyInfo.mesh} attitude={attitude === 'tumble' ? att.euler : att.euler} speed={U} dragN={drag} label={bodyInfo.label} />
          <div className="absolute left-3 top-3 flex flex-wrap gap-1.5">
            <select className="input py-1 text-[11.5px]" value={body} onChange={(e) => { const v = e.target.value; setBody(v); setCadId(null); setCdChoice('auto'); const car = CAR_BODIES.includes(v); setAttitude(car ? 'head' : 'face'); setSpeed(car ? 2 : null); }}>
              <optgroup label="Final design">
                <option value="carkit">Car + Pyro Bot kit</option>
                <option value="kit">Pyro Bot kit only</option>
                <option value="car">Car only (FNK0041)</option>
              </optgroup>
              {cad.map((c) => (
                <option key={c.id} value={`cad:${c.id}`}>CAD · {c.name}</option>
              ))}
            </select>
            <select className="input py-1 text-[11.5px]" value={attitude} onChange={(e) => setAttitude(e.target.value as keyof typeof ATTITUDES)}>
              {Object.entries(ATTITUDES).filter(([k]) => (isCar ? k === 'head' || k === 'side' : k !== 'head' && k !== 'side')).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
            </select>
          </div>
          <div className="absolute bottom-2 left-3 text-[10px] text-dim">Streaks: potential flow around the equivalent sphere (illustrative). Forces: quadratic drag F = ½ρC<sub>d</sub>AU².</div>
        </div>
        {isCar ? (kit ? <CarPanel kit={kit} carMass={carMass} setCarMass={setCarMass} carCogH={carCogH} setCarCogH={setCarCogH} rho={rho} cd={cd} U={U} /> : <Spinner />) : (<>
        <Panel title={`Flight study from ${design.label}'s simulated launch`} right={<><SourceBadge source="simulated" /><span className="text-[10px] text-dim">point-mass RK4 · {(launch.speed).toFixed(2)} m/s @ {(launch.angle * 180 / Math.PI).toFixed(1)}° from {(launch.height * 1000).toFixed(0)} mm</span></>}>
          <LineChart height={170} xLabel="distance (m)" yLabel="height (m)" series={flights.map((f) => ({ name: `${f.name} · ${(f.range * 1000).toFixed(0)} mm`, x: f.x, y: f.y, color: f.color, dashed: f.dashed }))} markers={[{ x: useLab.getState().goals.target, label: 'target', color: '#ff6a2b' }]} />
          <div className="mt-2 grid grid-cols-4 gap-3 text-[11.5px]">
            <Stat label="Drag cost vs vacuum" value={`${((1 - flights[1]!.range / flights[0]!.range) * 100).toFixed(1)}%`} />
            <Stat label="Energy lost to drag" value={`${flights[1]!.dragWork.toFixed(2)} J`} />
            <Stat label="Crosswind drift (2 m/s)" value={`${(flights[4]!.lateral * 1000).toFixed(0)} mm`} />
            <Stat label="Best angle in still air" value={`${(best.angle * 180 / Math.PI).toFixed(1)}° → ${(best.range * 1000).toFixed(0)} mm`} />
          </div>
        </Panel>
        <Panel
          title="Full-physics wind & altitude sweep (Rapier 1 kHz + XPBD cloth)"
          right={<button className="btn py-1" onClick={runSweep} disabled={sweeping}>{sweeping ? <Spinner size={12} /> : '▶'} Run 8 simulations</button>}
        >
          {sweepErr && <ErrorBox error={sweepErr} onRetry={runSweep} />}
          {!sweep?.length ? (
            <Empty>Re-runs the complete machine — arm, release, cloth unfolding with shielded aerodynamic pressure — under head/tail/cross winds and at altitude (Denver, 3500 m).</Empty>
          ) : (
            <div className="grid grid-cols-2 gap-4">
              <LineChart
                height={150}
                xLabel="wind along throw (m/s)"
                yLabel="range (mm)"
                series={[{ name: 'range', x: sweep.filter((s) => !s.lateral && !s.altitude).sort((a, b) => a.wind - b.wind).map((s) => s.wind), y: sweep.filter((s) => !s.lateral && !s.altitude).sort((a, b) => a.wind - b.wind).map((s) => s.range * 1000), color: '#ff6a2b', source: 'simulated' }]}
              />
              <table className="w-full self-start text-[11.5px]">
                <thead><tr className="text-left text-[10px] uppercase tracking-wider text-dim"><th className="font-normal">Case</th><th className="text-right font-normal">Range</th><th className="text-right font-normal">Drift</th><th className="text-right font-normal">Open</th></tr></thead>
                <tbody>
                  {[...sweep].sort((a, b) => a.altitude - b.altitude || a.lateral - b.lateral || a.wind - b.wind).map((s, i) => (
                    <tr key={i} className="border-t border-line/60">
                      <td className="py-0.5 text-mute">{s.altitude ? `${s.altitude} m altitude` : s.lateral ? `${s.lateral} m/s crosswind` : s.wind === 0 ? 'still air' : `${Math.abs(s.wind)} m/s ${s.wind > 0 ? 'tail' : 'head'}wind`}</td>
                      <td className="num text-right text-ink">{(s.range * 1000).toFixed(0)} mm</td>
                      <td className="num text-right text-mute">{(s.side * 1000).toFixed(0)} mm</td>
                      <td className="num text-right text-mute">{Number.isFinite(s.coverage) ? `${(s.coverage * 100).toFixed(0)}%` : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
        </>)}
      </div>
      <div className="flex min-h-0 flex-col gap-3 overflow-y-auto [&>*]:shrink-0">
        <Panel title="Test conditions">
          <label className="block text-[11px] text-mute">
            Wind speed <span className="num float-right text-ink">{U.toFixed(1)} m/s</span>
            <input type="range" min={0.5} max={15} step={0.1} value={U} onChange={(e) => setSpeed(+e.target.value)} className="w-full accent-[#ff6a2b]" />
          </label>
          <label className="mt-2 block text-[11px] text-mute">
            Altitude <span className="num float-right text-ink">{altitude} m · ρ = {rho.toFixed(3)} kg/m³</span>
            <input type="range" min={0} max={4000} step={100} value={altitude} onChange={(e) => setAltitude(+e.target.value)} className="w-full accent-[#ff6a2b]" />
          </label>
          <label className="mt-2 block text-[11px] text-mute">
            Drag coefficient
            <select className="input mt-1 w-full py-1 text-[11.5px]" value={cdChoice} onChange={(e) => setCdChoice(e.target.value)}>
              <option value="auto">Auto — {bodyInfo.cdAuto.toFixed(2)}</option>
              {DRAG_SHAPES.map((d) => <option key={d.id} value={d.id}>{d.label} — {d.cd}</option>)}
              <option value="custom">Custom…</option>
            </select>
          </label>
          {cdChoice === 'custom' && <input type="number" step={0.01} className="input mt-1 w-full" value={cdCustom} onChange={(e) => setCdCustom(+e.target.value)} />}
          <p className="mt-1.5 text-[10.5px] leading-snug text-dim">{cdChoice === 'auto' ? bodyInfo.cdReason : DRAG_SHAPES.find((d) => d.id === cdChoice)?.ref ?? 'User-specified coefficient.'}</p>
        </Panel>
        <Panel title="Aerodynamic results" right={<span className="text-[10px] text-dim">C<sub>d</sub> is an assumption, not a measurement</span>}>
          <div className="grid grid-cols-2 gap-x-4 gap-y-2.5">
            <Stat label="Frontal area" value={`${(area * 1e4).toFixed(1)} cm²`} />
            <Stat label="Drag coefficient" value={cd.toFixed(2)} />
            <Stat label={`Drag at ${U.toFixed(1)} m/s`} value={`${drag.toFixed(3)} N`} />
            <Stat label="Drag / weight" value={`${((drag / (bodyInfo.mass * 9.81)) * 100).toFixed(1)}%`} />
            <Stat label="Reynolds number" value={Re.toExponential(2)} />
            <Stat label="Terminal velocity" value={`${vt.toFixed(1)} m/s`} />
            <Stat label="Dynamic pressure" value={`${(0.5 * rho * U * U).toFixed(1)} Pa`} />
            <Stat label="Body mass" value={`${(bodyInfo.mass * 1000).toFixed(0)} g`} />
          </div>
        </Panel>
        <Panel title="Drag vs airspeed · N">
          <LineChart
            height={150}
            xLabel="airspeed (m/s)"
            series={[
              { name: 'drag', x: speeds, y: speeds.map((v) => dragForce(v, cd, area, rho)), color: '#ff4d5e' },
              { name: 'weight', x: speeds, y: speeds.map(() => bodyInfo.mass * 9.81), color: '#5b626d', dashed: true },
            ]}
            markers={[{ x: U, label: 'test', color: '#ff6a2b' }, ...(vt < 15 ? [{ x: vt, label: 'v_t' }] : [])]}
          />
        </Panel>
        {!isCar && <Panel title="How the blanket's aero is simulated in the twin">
          <ul className="list-disc space-y-1 pl-4 text-[11px] leading-snug text-mute">
            <li>Before release the folded blanket is a rigid body; drag uses a projected-area lookup over 200 directions of its actual mesh.</li>
            <li>After release it becomes a 20×20 XPBD cloth. Each triangle gets pressure ½ρC<sub>d</sub>(v<sub>rel</sub>·n)² along its normal, shielded by a depth buffer so folded layers don’t double-count.</li>
            <li>Wind enters as the free-stream velocity; the energy ledger books drag work separately so it never hides as numerical drift.</li>
          </ul>
        </Panel>}
      </div>
    </div>
  );
}

function CarPanel({ kit, carMass, setCarMass, carCogH, setCarCogH, rho, cd, U }: { kit: FinalPart[]; carMass: number; setCarMass: (v: number) => void; carCogH: number; setCarCogH: (v: number) => void; rho: number; cd: number; U: number }) {
  const st = useMemo(() => carStability(kit, carMass, carCogH, rho, cd), [kit, carMass, carCogH, rho, cd]);
  const rows: [string, (s: typeof st.car) => string][] = [
    ['Mass', (s) => `${(s.mass * 1000).toFixed(0)} g`],
    ['CoG height', (s) => `${(s.cog[1] * 1000).toFixed(0)} mm`],
    ['CoG ahead of centre', (s) => `${(s.cog[0] * 1000).toFixed(0)} mm`],
    ['Side tip angle', (s) => `${s.tipSideDeg.toFixed(0)}°`],
    ['Nose-down tip angle', (s) => `${s.tipFwdDeg.toFixed(0)}°`],
    ['Tail-down tip angle', (s) => `${s.tipBackDeg.toFixed(0)}°`],
    ['Hard-braking limit', (s) => `${s.brakeG.toFixed(2)} g`],
    ['Frontal area', (s) => `${(s.frontArea * 1e4).toFixed(0)} cm²`],
    ['Side area', (s) => `${(s.sideArea * 1e4).toFixed(0)} cm²`],
    [`Drag power at ${U.toFixed(1)} m/s`, (s) => `${(0.5 * rho * cd * s.frontArea * U ** 3).toFixed(3)} W`],
    ['Crosswind to roll it over', (s) => `${s.rollWind.toFixed(1)} m/s`],
  ];
  const angles = Array.from({ length: 46 }, (_, i) => i);
  const margin = (s: typeof st.car, deg: number) => {
    const a = (deg * Math.PI) / 180;
    // horizontal distance from the CoG to the downhill wheel line on a side slope, mm (negative = tips)
    return ((CAR.width / 2) * Math.cos(a) - s.cog[1] * Math.sin(a)) * 1000;
  };
  return (
    <>
      <Panel title="Car + Pyro Bot: rigid-body stability" right={<SourceBadge source="simulated" />}>
        <div className="grid grid-cols-2 gap-3">
          <label className="block text-[11px] text-mute">
            Car mass (weigh yours) <span className="num float-right text-ink">{(carMass * 1000).toFixed(0)} g</span>
            <input type="range" min={0.4} max={2} step={0.01} value={carMass} onChange={(e) => setCarMass(+e.target.value)} className="w-full accent-[#ff6a2b]" />
          </label>
          <label className="block text-[11px] text-mute">
            Car CoG height <span className="num float-right text-ink">{(carCogH * 1000).toFixed(0)} mm</span>
            <input type="range" min={0.02} max={0.068} step={0.001} value={carCogH} onChange={(e) => setCarCogH(+e.target.value)} className="w-full accent-[#ff6a2b]" />
          </label>
        </div>
        <table className="mt-2 w-full text-[12px]">
          <thead><tr className="text-left text-[10px] uppercase tracking-wider text-dim"><th className="font-normal" /><th className="text-right font-normal">Car only</th><th className="text-right font-normal">Car + kit</th></tr></thead>
          <tbody>
            {rows.map(([k, f]) => (
              <tr key={k} className="border-t border-line/60">
                <td className="py-1 text-mute">{k}</td>
                <td className="num text-right text-mute">{f(st.car)}</td>
                <td className="num text-right text-ink">{f(st.withKit)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-2 text-[10.5px] leading-snug text-dim">
          Plate 230 × 145.6 mm and kit position come from the design’s CAD; the kit’s mass and CoG from its meshes. Car mass and CoG height are your inputs (not in the CAD); wheel contact is taken as the plate outline. Crosswind roll-over balances ½ρC<sub>d</sub>AU² at the side profile’s centroid against the weight’s restoring moment.
        </p>
      </Panel>
      <Panel title="Side slope: CoG distance inside the downhill wheels · mm">
        <LineChart
          height={150}
          xLabel="slope (°)"
          series={[
            { name: 'car only', x: angles, y: angles.map((a) => margin(st.car, a)), color: '#5b626d' },
            { name: 'car + kit', x: angles, y: angles.map((a) => margin(st.withKit, a)), color: '#ff6a2b' },
            { name: 'tips', x: angles, y: angles.map(() => 0), color: '#ff4d5e', dashed: true },
          ]}
        />
      </Panel>
    </>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-[10.5px] text-mute">{label}</div>
      <div className="num text-[14px] text-ink">{value}</div>
    </div>
  );
}

// ================================================================ validation

function ValidationLab() {
  const [rows, setRows] = useState<ValidationResult[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const bump = useLab((s) => s.bumpTests);
  const run = async () => {
    setBusy(true);
    setErr(null);
    try {
      const t0 = performance.now();
      const r = await validateInWorker();
      // aerodynamics checks run on the reduced-order integrator (cheap)
      const v = 5, th = Math.PI / 4;
      const vac = trajectory({ speed: v, angle: th, height: 0, mass: 1, cd: 0, area: 0 });
      const vt = terminalVelocity(0.05, 1.0, 0.02);
      const drop = trajectory({ speed: 0, angle: 0, height: 200, mass: 0.05, cd: 1.0, area: 0.02 });
      const opt = optimalAngle({ speed: 5, height: 0, mass: 1, cd: 0, area: 0 });
      const mk = (id: string, name: string, formula: string, expected: number, measured: number, unit: string, tol: number): ValidationResult => {
        const error = Math.abs(measured - expected) / Math.abs(expected);
        return { id, name, formula, expected, measured, unit, tolerance: tol, error, pass: error <= tol, wallMs: performance.now() - t0 };
      };
      setRows([
        ...r,
        mk('aero-vac', 'Flight integrator, vacuum range', 'R = v² sin 2θ / g', (v * v * Math.sin(2 * th)) / 9.81, vac.range, 'm', 0.001),
        mk('aero-vt', 'Terminal velocity (200 m drop)', 'v_t = √(2mg / ρC_dA)', vt, drop.impactSpeed, 'm/s', 0.005),
        mk('aero-opt', 'Optimal launch angle in vacuum', 'θ* = 45°', 45, (opt.angle * 180) / Math.PI, '°', 0.005),
      ]);
      bump(r.length);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => { void run(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const passed = rows?.filter((r) => r.pass).length ?? 0;
  return (
    <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 overflow-y-auto lg:grid-cols-[minmax(0,1fr)_360px] lg:overflow-hidden">
      <Panel title="Engine vs. closed-form physics" right={<>{rows && <span className={`text-[11px] ${passed === rows.length ? 'text-good' : 'text-bad'}`}>{passed}/{rows.length} pass</span>}<button className="btn py-1" onClick={run} disabled={busy}>{busy ? <Spinner size={12} /> : '↻'} Re-run</button></>} className="overflow-hidden">
        {err && <ErrorBox error={err} onRetry={run} />}
        {!rows ? (
          <Empty><Spinner /> &nbsp;Running the same Rapier engine the twin uses on textbook problems…</Empty>
        ) : (
          <div className="h-full overflow-y-auto">
            <table className="w-full text-[12px]">
              <thead>
                <tr className="text-left text-[10px] uppercase tracking-wider text-dim">
                  <th className="pb-2 font-normal">Test</th><th className="pb-2 font-normal">Reference</th><th className="pb-2 text-right font-normal">Expected</th><th className="pb-2 text-right font-normal">Simulated</th><th className="pb-2 text-right font-normal">Error</th><th className="pb-2 text-right font-normal">Limit</th><th className="pb-2 text-right font-normal"></th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className="border-t border-line/60">
                    <td className="py-2 text-ink">{r.name}</td>
                    <td className="py-2 font-mono text-[11px] text-mute">{r.formula}</td>
                    <td className="num py-2 text-right text-mute">{fmt(r.expected)} {r.unit}</td>
                    <td className="num py-2 text-right text-ink">{fmt(r.measured)} {r.unit}</td>
                    <td className="num py-2 text-right text-ink">{(r.error * 100).toFixed(3)}%</td>
                    <td className="num py-2 text-right text-dim">{(r.tolerance * 100).toFixed(1)}%</td>
                    <td className={`py-2 text-right ${r.pass ? 'text-good' : 'text-bad'}`}>{r.pass ? '✓ pass' : '✕ fail'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="mt-4">
              <div className="label mb-2">Error vs. limit</div>
              <Bars items={rows.map((r) => ({ label: r.name, value: r.error / r.tolerance, color: r.pass ? '#43d08a' : '#ff4d5e' }))} max={1} format={(v) => `${(v * 100).toFixed(0)}% of limit`} />
            </div>
          </div>
        )}
      </Panel>
      <div className="flex min-h-0 flex-col gap-3 overflow-y-auto [&>*]:shrink-0">
        <Panel title="Why trust the twin">
          <ul className="list-disc space-y-1.5 pl-4 text-[11.5px] leading-snug text-mute">
            <li>Every test runs in a web worker on the <span className="text-ink">same engine code</span> the launcher simulations use (Rapier at 1 kHz with our spring, motor, latch and stop elements).</li>
            <li>Energy: the spring–mass test checks the ledger stays within 2% (the drift check also runs on every design).</li>
            <li>Rapier applies forces at the body origin; the engine adds the torque about the true centre of mass so off-centre loads are exact.</li>
            <li>Position-dependent forces are evaluated mid-step (x + β·v·dt, β = 7/16 for 8 substeps) to stop springs pumping energy in.</li>
            <li>Aerodynamics: the flight integrator (RK4) reproduces vacuum ballistics and terminal velocity; the engine’s drag test compares against an RK4 reference.</li>
          </ul>
        </Panel>
        <Panel title="Known limits">
          <ul className="list-disc space-y-1.5 pl-4 text-[11.5px] leading-snug text-mute">
            <li>Drag coefficients are literature values unless calibrated against video.</li>
            <li>Structural checks are beam/shear/bearing hand-calcs driven by simulated peak loads, not FEA.</li>
            <li>Cloth is 20×20 XPBD; fine wrinkling and porosity are not resolved.</li>
          </ul>
        </Panel>
      </div>
    </div>
  );
}

function fmt(v: number) {
  const a = Math.abs(v);
  return a >= 100 ? v.toFixed(1) : a >= 1 ? v.toFixed(4) : v.toPrecision(4);
}

// ================================================================ CAD

function CadLab({ onTunnel }: { onTunnel: (id: string) => void }) {
  const cad = useLab((s) => s.cad);
  const addCad = useLab((s) => s.addCad);
  const [sel, setSel] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [drag, setDrag] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const asset = cad.find((c) => c.id === sel) ?? cad[cad.length - 1] ?? null;
  const ingest = async (files: FileList | File[]) => {
    setErr(null);
    setBusy(true);
    for (const f of Array.from(files)) {
      try {
        const a = await loadCadFile(f);
        addCad(a);
        setSel(a.id);
      } catch (e) {
        setErr(`${f.name}: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
    setBusy(false);
  };
  const sample = async (file: string) => {
    setErr(null);
    try {
      const a = await loadSample(file);
      addCad(a);
      setSel(a.id);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  };
  return (
    <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 overflow-y-auto lg:grid-cols-[300px_minmax(0,1fr)_380px] lg:overflow-hidden">
      <div className="flex min-h-0 flex-col gap-3">
        <div
          onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
          onDragLeave={() => setDrag(false)}
          onDrop={(e) => { e.preventDefault(); setDrag(false); void ingest(e.dataTransfer.files); }}
          onClick={() => input.current?.click()}
          className={`flex h-36 shrink-0 cursor-pointer flex-col items-center justify-center rounded-2xl border border-dashed text-center transition ${drag ? 'border-accent bg-accent/10' : 'border-[#3a414c] hover:border-accent/60'}`}
        >
          <input ref={input} type="file" accept=".stl,.obj,.3mf,.step,.stp" multiple className="hidden" onChange={(e) => e.target.files && void ingest(e.target.files)} />
          {busy ? <Spinner /> : <div className="text-[22px] text-accent">⇪</div>}
          <div className="mt-1 text-[12.5px] text-ink">Drop CAD files here</div>
          <div className="text-[10.5px] text-dim">STL · OBJ · 3MF — parsed locally, never uploaded</div>
        </div>
        <div className="flex shrink-0 flex-wrap gap-1.5">
          {SAMPLE_CAD.map((s) => (
            <button key={s.file} className="btn py-1 text-[11px]" onClick={() => sample(s.file)}>+ {s.label}</button>
          ))}
        </div>
        {err && <ErrorBox error={err} />}
        <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto">
          {cad.map((c) => (
            <button key={c.id} onClick={() => setSel(c.id)} className={`w-full rounded-xl border px-3 py-2 text-left ${asset?.id === c.id ? 'border-accent/60 bg-accent/5' : 'border-line bg-panel hover:border-[#3a414c]'}`}>
              <div className="truncate text-[12.5px] text-ink">{c.name}</div>
              <div className="text-[10.5px] text-dim">{c.fileName} · {c.health.triangles.toLocaleString()} tris · {c.health.watertight ? <span className="text-good">watertight</span> : <span className="text-warn">open mesh</span>}</div>
            </button>
          ))}
          {!cad.length && <Empty>No parts yet. Your uploads appear here, and can replace the arm or payload of any iteration.</Empty>}
        </div>
      </div>
      {asset ? <CadDetail key={asset.id} asset={asset} onTunnel={onTunnel} /> : <Panel className="col-span-2"><Empty>Upload a part or load a sample to analyse it.</Empty></Panel>}
    </div>
  );
}

function CadPreview({ mesh }: { mesh: Mesh }) {
  const geo = useMemo(() => {
    let mnY = Infinity, cx = 0, cz = 0;
    const n = mesh.positions.length / 3;
    for (let i = 0; i < n; i++) { mnY = Math.min(mnY, mesh.positions[i * 3 + 1]!); cx += mesh.positions[i * 3]!; cz += mesh.positions[i * 3 + 2]!; }
    cx /= n; cz /= n;
    const p = new Float32Array(mesh.positions.length);
    for (let i = 0; i < n; i++) { p[i * 3] = mesh.positions[i * 3]! - cx; p[i * 3 + 1] = mesh.positions[i * 3 + 1]! - mnY; p[i * 3 + 2] = mesh.positions[i * 3 + 2]! - cz; }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    g.setIndex(new THREE.BufferAttribute(mesh.indices, 1));
    const ng = g.toNonIndexed();
    ng.computeVertexNormals();
    ng.computeBoundingSphere();
    return ng;
  }, [mesh]);
  const r = geo.boundingSphere?.radius ?? 0.1;
  return (
    <Studio initial={[r * 2.2, r * 1.6, r * 2.6]} lookAt={[0, r * 0.6, 0]} distanceMarks={false}>
      <mesh geometry={geo} castShadow receiveShadow>
        <meshStandardMaterial color="#ff6a2b" roughness={0.55} />
      </mesh>
      <lineSegments geometry={new THREE.EdgesGeometry(geo, 30)}>
        <lineBasicMaterial color="#ffb38a" transparent opacity={0.35} />
      </lineSegments>
    </Studio>
  );
}

function CadDetail({ asset, onTunnel }: { asset: CadAsset; onTunnel: (id: string) => void }) {
  const updateCad = useLab((s) => s.updateCad);
  const addMesh = useLab((s) => s.addMesh);
  const addDesign = useLab((s) => s.addDesign);
  const select = useLab((s) => s.select);
  const setTab = useLab((s) => s.setTab);
  useLab((s) => s.selectedId);
  const base = selectedDesign();
  const an = useMemo(() => analyseCad(asset), [asset]);
  const m = useMemo(() => scaled(asset.mesh, UNITS[asset.unit]), [asset]);

  const useAs = (role: 'arm' | 'payload') => {
    const meshId = `${asset.id}-${role}`;
    addMesh(meshId, role === 'arm' ? toArmFrame(asset.mesh) : centred(asset.mesh));
    const params = { ...base.params };
    if (role === 'arm') params.armLength = Math.min(0.6, Math.max(0.12, armLengthOf(asset.mesh, asset.unit) - 0.01));
    if (role === 'payload') params.payloadMass = an.mass;
    const id = addDesign({
      ...base,
      id: `d${Date.now().toString(36)}`,
      label: 'V?',
      parentId: base.id,
      name: `${base.name} + ${asset.name}`,
      params,
      tested: false,
      author: 'human',
      customParts: [...base.customParts.filter((c) => c.role !== role), { id: `cp-${asset.id}`, name: asset.name, meshId, role, material: asset.material, infill: asset.infill, scale: UNITS[asset.unit], offset: [0, 0, 0], cd: role === 'payload' ? an.aero.cdGuess : undefined }],
      changeSummary: `Uploaded CAD "${asset.fileName}" as the ${role}`,
      notes: '',
    });
    select(id);
    setTab('prove');
  };

  return (
    <>
      <div className="flex min-h-0 flex-col gap-3">
        <div className="relative min-h-0 flex-1 overflow-hidden rounded-2xl border border-line">
          <CadPreview mesh={m} />
          <div className="absolute left-3 top-3 rounded-md bg-panel/80 px-2 py-1 text-[11px] text-mute backdrop-blur">
            {an.sizeMm.map((v) => v.toFixed(1)).join(' × ')} mm
          </div>
        </div>
        <div className="flex shrink-0 flex-wrap gap-2">
          <button className="btn btn-accent" onClick={() => useAs('arm')}>Use as {base.label}'s arm → simulate</button>
          <button className="btn" onClick={() => useAs('payload')}>Use as payload → simulate</button>
          <button className="btn" onClick={() => onTunnel(asset.id)}>Wind-tunnel it</button>
        </div>
      </div>
      <div className="flex min-h-0 flex-col gap-3 overflow-y-auto [&>*]:shrink-0">
        <Panel title={asset.fileName}>
          <div className="grid grid-cols-3 gap-2 text-[11px]">
            <label className="text-mute">Units
              <select className="input mt-0.5 w-full py-1" value={asset.unit} onChange={(e) => updateCad(asset.id, { unit: e.target.value as Unit })}>
                {Object.keys(UNITS).map((u) => <option key={u}>{u}</option>)}
              </select>
            </label>
            <label className="text-mute">Material
              <select className="input mt-0.5 w-full py-1" value={asset.material} onChange={(e) => updateCad(asset.id, { material: e.target.value as MaterialName })}>
                {(Object.keys(MATERIALS) as MaterialName[]).filter((k) => k !== 'electronics' && k !== 'fabric').map((k) => <option key={k}>{k}</option>)}
              </select>
            </label>
            <label className="text-mute">Infill
              <select className="input mt-0.5 w-full py-1" value={asset.infill} disabled={!MATERIALS[asset.material].printable} onChange={(e) => updateCad(asset.id, { infill: +e.target.value })}>
                {[0.15, 0.2, 0.3, 0.5, 0.8, 1].map((v) => <option key={v} value={v}>{v * 100}%</option>)}
              </select>
            </label>
          </div>
          {an.warnings.map((w) => <div key={w} className="mt-2 rounded-md bg-warn/10 px-2 py-1 text-[11px] text-warn">{w}</div>)}
        </Panel>
        <Panel title="Mass properties" right={<SourceBadge source="simulated" />}>
          <div className="grid grid-cols-2 gap-x-4 gap-y-2">
            <Stat label="Solid volume" value={`${an.volumeCm3.toFixed(1)} cm³`} />
            <Stat label={`Mass (${asset.material}${MATERIALS[asset.material].printable ? `, ${asset.infill * 100}% infill` : ''})`} value={`${(an.mass * 1000).toFixed(1)} g`} />
            <Stat label="Centre of mass" value={an.massProps.com.map((v) => (v * 1000).toFixed(1)).join(', ') + ' mm'} />
            <Stat label="Principal inertia" value={an.principal.map((v) => (v * 1e6).toFixed(1)).join(' / ') + ' kg·cm²'} />
            <Stat label="Mesh" value={`${asset.health.triangles.toLocaleString()} tris`} />
            <Stat label="Fits P1S bed" value={an.printable ? 'yes' : 'no — split it'} />
          </div>
          <p className="mt-2 text-[10.5px] text-dim">Exact signed-tetrahedron integration; printed parts use a 1.2 mm solid shell + infill density model.</p>
        </Panel>
        <Panel title="Aerodynamic profile" right={<SourceBadge source="simulated" />}>
          <div className="grid grid-cols-2 gap-x-4 gap-y-2">
            <Stat label="Frontal area (x / y / z)" value={[an.aero.areaX, an.aero.areaY, an.aero.areaZ].map((a) => (a * 1e4).toFixed(1)).join(' / ') + ' cm²'} />
            <Stat label="Min / max over 80 dirs" value={`${(an.aero.minArea * 1e4).toFixed(1)} – ${(an.aero.maxArea * 1e4).toFixed(1)} cm²`} />
            <Stat label="Wetted area" value={`${(an.aero.wetted * 1e4).toFixed(0)} cm²`} />
            <Stat label="Estimated Cd" value={an.aero.cdGuess.toFixed(2)} />
          </div>
          <p className="mt-2 text-[10.5px] text-dim">{an.aero.cdGuessReason}</p>
        </Panel>
      </div>
    </>
  );
}
