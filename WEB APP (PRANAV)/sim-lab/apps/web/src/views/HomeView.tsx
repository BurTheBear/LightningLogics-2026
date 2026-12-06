import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { useLab } from '../lib/store';
import { FINAL, PART_COLOR, assetUrl, loadFinalParts, analyzeKit, type FinalPart, type KitAnalysis } from '../lib/finalDesign';
import { Studio, isSimPaused } from '../three/Studio';
import { SourceBadge, Spinner, type Provenance } from '../components/ui';

export function HomeView() {
  const [parts, setParts] = useState<FinalPart[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [view, setView] = useState<'3d' | number>('3d');
  const [hover, setHover] = useState<FinalPart | null>(null);
  useEffect(() => {
    loadFinalParts().then(setParts, (e: unknown) => setErr(e instanceof Error ? e.message : String(e)));
  }, []);
  const grams = parts ? parts.reduce((s, p) => s + p.mass, 0) * 1000 : null;
  const an = useMemo(() => (parts ? analyzeKit(parts) : null), [parts]);
  const [showCog, setShowCog] = useState(true);

  return (
    <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 overflow-y-auto lg:grid-cols-[minmax(0,1.5fr)_minmax(340px,1fr)] lg:overflow-hidden">
      {/* final design */}
      <section className="flex min-h-[520px] flex-col gap-3">
        <div className="flex items-end justify-between gap-3">
          <div>
            <div className="label text-accent">Final design · physics & hardware analysis</div>
            <h1 className="text-[26px] font-semibold tracking-tight">{FINAL.name}</h1>
            <p className="text-[13px] text-mute">{FINAL.edition} · body kit for the {FINAL.car.replace(' (not printed)', '')}</p>
          </div>
          <div className="flex rounded-xl border border-line p-0.5">
            <button onClick={() => setView('3d')} className={`rounded-lg px-3 py-1 text-[12px] ${view === '3d' ? 'bg-panel2 text-ink' : 'text-mute'}`}>3D</button>
            {FINAL.renders.map((r, i) => (
              <button key={r.file} onClick={() => setView(i)} className={`rounded-lg px-2.5 py-1 text-[12px] ${view === i ? 'bg-panel2 text-ink' : 'text-mute hover:text-ink'}`}>{r.label}</button>
            ))}
          </div>
        </div>
        <div className="relative h-[380px] shrink-0 overflow-hidden rounded-3xl border border-line bg-graphite lg:h-auto lg:min-h-0 lg:flex-1 lg:shrink">
          {view === '3d' ? (
            parts ? (
              <Studio target={null} distanceMarks={false} initial={[0.55, 0.38, 0.55]} lookAt={[0.07, 0.06, 0]}>
                <FinalModel parts={parts} onHover={setHover} an={showCog ? an : null} />
              </Studio>
            ) : (
              <div className="flex h-full items-center justify-center text-[13px] text-mute">{err ?? <Spinner />}</div>
            )
          ) : (
            <img src={assetUrl(`final/renders/${FINAL.renders[view]!.file}`)} alt={FINAL.renders[view]!.label} className="h-full w-full object-contain" />
          )}
          {view === '3d' && (
            <div className="pointer-events-none absolute left-4 top-4 rounded-xl bg-black/50 px-3 py-2 text-[12px] backdrop-blur">
              {hover ? (
                <>
                  <div className="font-medium">{hover.name}</div>
                  <div className="text-mute">{hover.role}</div>
                  <div className="num text-mute">{(hover.mass * 1000).toFixed(1)} g · {hover.size.map((v) => Math.round(v * 1000)).join(' × ')} mm</div>
                </>
              ) : (
                <span className="text-mute">Drag to orbit · hover a part{showCog ? ' · orange dot = centre of mass' : ''}</span>
              )}
            </div>
          )}
        </div>
        <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
          <Fact k="Printed parts" v={String(FINAL.parts.length)} note="2 colours, 2 nozzles" />
          <Fact k="One plate" v={`${FINAL.plate.w}×${FINAL.plate.d}`} note="mm, no supports" />
          <Fact k="PLA" v={grams ? `${grams.toFixed(0)} g` : '…'} note="3 walls · 30% infill" src="simulated" />
          <Fact k="Car fit" v={`${FINAL.fit.clearancePerSide} mm`} note={`per side on the ${FINAL.fit.boardWidth} mm board`} />
        </div>
        <div className="flex flex-wrap items-center gap-2 text-[12px]">
          <span className="text-mute">Print files:</span>
          {FINAL.plates.map((p) => (
            <a key={p} className="btn py-1 text-[12px]" href={assetUrl(`final/plates/${p}`)} download>{p.replace('X2D_SINGLE_PLATE_', '').replace('.stl', '').replace(/_/g, ' ').toLowerCase()}</a>
          ))}
          <span className="text-dim">{FINAL.settings}</span>
        </div>
      </section>

      <section className="flex min-h-0 flex-col gap-3 overflow-y-auto pr-1">
        <Analysis an={an} showCog={showCog} setShowCog={setShowCog} />
        {parts && <PartsTable parts={parts} total={an?.mass ?? 0} />}
        <Tools />
      </section>
    </div>
  );
}

function Fact({ k, v, note, src }: { k: string; v: string; note: string; src?: Provenance }) {
  return (
    <div className="rounded-2xl border border-line bg-panel px-3 py-2.5">
      <div className="flex items-center justify-between"><span className="label">{k}</span>{src && <SourceBadge source={src} />}</div>
      <div className="num mt-0.5 text-[18px]">{v}</div>
      <div className="text-[11px] text-dim">{note}</div>
    </div>
  );
}

function FinalModel({ parts, onHover, an }: { parts: FinalPart[]; onHover: (p: FinalPart | null) => void; an: KitAnalysis | null }) {
  const group = useRef<THREE.Group>(null);
  const [hovered, setHovered] = useState<string | null>(null);
  const geos = useMemo(
    () =>
      parts.map((p) => {
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.BufferAttribute(p.mesh.positions, 3));
        g.setIndex(new THREE.BufferAttribute(p.mesh.indices, 1));
        const ng = g.toNonIndexed();
        g.dispose();
        ng.computeVertexNormals();
        return ng;
      }),
    [parts],
  );
  useEffect(() => () => { geos.forEach((g) => g.dispose()); }, [geos]);
  const centre = useMemo(() => {
    const b = new THREE.Box3();
    geos.forEach((g) => { g.computeBoundingBox(); b.union(g.boundingBox!); });
    return b.getCenter(new THREE.Vector3());
  }, [geos]);
  useFrame((_, dt) => {
    if (document.hidden || isSimPaused()) return;
    if (group.current && !hovered) group.current.rotation.y += Math.min(dt, 0.05) * 0.18;
  });
  return (
    <group position={[0.07, 0, 0]}>
      <group ref={group}>
        <group position={[-centre.x, 0, -centre.z]}>
          {parts.map((p, i) => (
            <mesh
              key={p.file}
              geometry={geos[i]}
              castShadow
              receiveShadow
              onPointerOver={(e) => { e.stopPropagation(); setHovered(p.file); onHover(p); }}
              onPointerOut={() => { setHovered(null); onHover(null); }}
            >
              <meshStandardMaterial color={PART_COLOR[p.color]} roughness={0.62} metalness={0.05} emissive={hovered === p.file ? '#fc734d' : '#000'} emissiveIntensity={hovered === p.file ? 0.35 : 0} />
            </mesh>
          ))}
          {an && (
            <>
              <mesh position={an.com}>
                <sphereGeometry args={[0.006, 20, 20]} />
                <meshBasicMaterial color="#fc734d" depthTest={false} transparent />
              </mesh>
              <line>
                <bufferGeometry attach="geometry" onUpdate={(g) => g.setFromPoints([new THREE.Vector3(...an.com), new THREE.Vector3(an.com[0], 0.001, an.com[2])])} />
                <lineBasicMaterial color="#fc734d" />
              </line>
              <lineLoop>
                <bufferGeometry attach="geometry" onUpdate={(g) => g.setFromPoints(an.footprint.map(([x, z]) => new THREE.Vector3(x, 0.001, z)))} />
                <lineBasicMaterial color="#fc734d" transparent opacity={0.7} />
              </lineLoop>
            </>
          )}
        </group>
      </group>
    </group>
  );
}

function Analysis({ an, showCog, setShowCog }: { an: KitAnalysis | null; showCog: boolean; setShowCog: (v: boolean) => void }) {
  if (!an) return <div className="flex h-40 items-center justify-center rounded-3xl border border-line bg-panel"><Spinner /></div>;
  const mm = (v: number) => (v * 1000).toFixed(0);
  const passed = an.findings.filter((f) => f.ok).length;
  return (
    <div className="rounded-3xl border border-line bg-panel p-4">
      <div className="flex items-center justify-between">
        <div className="text-[13px] font-semibold">Analysis</div>
        <label className="flex items-center gap-1.5 text-[11.5px] text-mute"><input type="checkbox" checked={showCog} onChange={(e) => setShowCog(e.target.checked)} /> show CoG & footprint</label>
      </div>
      <p className="mt-1 text-[12.5px] leading-relaxed text-mute">
        {FINAL.name} weighs <b className="text-ink">{(an.mass * 1000).toFixed(0)} g</b> of PLA across {FINAL.parts.length} parts. Its centre of mass sits {mm(an.com[1])} mm above its feet (on the car’s plate) and {mm(an.margin)} mm inside the footprint, so on its own feet it tips at <b className="text-ink">{an.tipAngleDeg.toFixed(0)}°</b>. {passed} of {an.findings.length} checks pass.
      </p>
      <div className="mt-3 grid grid-cols-3 gap-2">
        <Mini k="CoG height" v={`${mm(an.com[1])} mm`} />
        <Mini k="Tip angle" v={`${an.tipAngleDeg.toFixed(0)}°`} />
        <Mini k="Envelope" v={`${mm(an.size[0])}×${mm(an.size[2])}×${mm(an.size[1])}`} />
      </div>
      <div className="mt-3 space-y-1.5">
        {an.findings.map((f) => (
          <div key={f.title} className="flex gap-2.5 rounded-xl bg-panel2/60 px-3 py-2">
            <span className={`mt-1 h-2 w-2 shrink-0 rounded-full ${f.ok ? 'bg-good' : 'bg-warn'}`} />
            <div>
              <div className="text-[12.5px]">{f.title}</div>
              <div className="text-[11.5px] text-dim">{f.detail}</div>
            </div>
          </div>
        ))}
      </div>
      <div className="mt-2 flex items-center gap-2 text-[10.5px] text-dim"><SourceBadge source="simulated" /> From the CAD meshes at 30% infill, 3 walls. The car itself is not included.</div>
    </div>
  );
}

function Mini({ k, v }: { k: string; v: string }) {
  return (
    <div className="rounded-xl border border-line px-2.5 py-1.5">
      <div className="text-[10.5px] text-dim">{k}</div>
      <div className="num text-[14px]">{v}</div>
    </div>
  );
}

function PartsTable({ parts, total }: { parts: FinalPart[]; total: number }) {
  const sorted = [...parts].sort((a, b) => b.mass - a.mass);
  return (
    <div className="rounded-3xl border border-line bg-panel p-4">
      <div className="mb-2 text-[13px] font-semibold">Parts</div>
      <div className="space-y-1">
        {sorted.map((p) => (
          <div key={p.file} className="flex items-center gap-2.5 text-[12px]" title={p.role}>
            <span className="h-2.5 w-2.5 shrink-0 rounded-sm border border-white/15" style={{ background: PART_COLOR[p.color] }} />
            <span className="min-w-0 flex-1 truncate">{p.name}</span>
            <div className="h-1.5 w-20 overflow-hidden rounded bg-panel2"><div className="h-full bg-accent/70" style={{ width: `${(p.mass / total) * 100}%` }} /></div>
            <span className="num w-14 text-right text-mute">{(p.mass * 1000).toFixed(1)} g</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function Tools() {
  const setTab = useLab((s) => s.setTab);
  const items = [
    { id: 'prove' as const, label: 'Simulator', note: 'Rigid-body runs of each iteration' },
    { id: 'lab' as const, label: 'Physics Lab', note: 'Aerodynamics, validation, your CAD' },
    { id: 'schematic' as const, label: 'Hardware', note: 'Arduino, power and wiring checks' },
  ];
  return (
    <div className="grid grid-cols-3 gap-2">
      {items.map((t) => (
        <button key={t.id} onClick={() => setTab(t.id)} className="rounded-2xl border border-line bg-panel px-3 py-2.5 text-left hover:border-accent/50">
          <div className="text-[12.5px]">{t.label} →</div>
          <div className="text-[10.5px] text-dim">{t.note}</div>
        </button>
      ))}
    </div>
  );
}
