import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import type { AssemblyGuide, AiEnvelope, DesignFile, Mechanism, Part } from '@lab/schema';
import type { Bom, FabPlan, SimResult } from '@lab/sim';
import { Studio } from '../../three/Studio';
import { lookFor, partGeometry } from '../../three/trace';
import { useLab } from '../../lib/store';
import { aiCall, cached } from '../../lib/ai';
import { assemblyByRule } from '../../lib/assembly';
import { Panel, SourceBadge, Spinner, ErrorBox, type Provenance } from '../../components/ui';
import { REVISED_SCHEMATIC } from '../MakeView';

interface Placed {
  part: Part;
  pos: THREE.Vector3;
  quat: THREE.Quaternion;
  dir: THREE.Vector3;
}

export function AssemblyPanel({ design, mech, plan, bom, result }: { design: DesignFile; mech: Mechanism; plan: FabPlan; bom: Bom; result: SimResult | null }) {
  const aiOk = useLab((s) => s.aiStatus.available && !s.offline);
  const rule = useMemo(() => assemblyByRule(mech, plan, true), [mech, plan]);
  const recorded = useMemo(() => cached<AssemblyGuide>('assembly', design.id), [design.id]);
  const [env, setEnv] = useState<AiEnvelope<AssemblyGuide> | null>(null);
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState(0);
  const [exploded, setExploded] = useState(false);
  useEffect(() => {
    setEnv(null);
    setStep(0);
  }, [design.id]);

  const guide: AssemblyGuide = env?.ok && env.data ? env.data : recorded ?? rule;
  const source: Provenance = env?.ok ? (env.origin === 'cache' ? 'cache' : 'ai_estimate') : recorded ? 'cache' : 'fallback';
  const cur = guide.steps[Math.min(step, guide.steps.length - 1)];

  const write = async () => {
    setBusy(true);
    const parts = mech.bodies.flatMap((b) => b.parts.map((p) => ({ id: p.id, name: p.name, role: p.role, material: p.material, printed: p.printed, body: b.id })));
    const r = await aiCall<AssemblyGuide>(
      'assembly',
      { design: { id: design.id, label: design.label, name: design.name, concept: design.concept, params: design.params }, parts, bom: bom.lines.map((l) => ({ item: l.item, spec: l.spec, qty: l.qty, refs: l.refs })), splitParts: plan.warnings },
      'assembly',
      undefined,
      design.id,
    );
    setEnv(r);
    setStep(0);
    setBusy(false);
  };

  // which step first mentions each part
  const firstStep = useMemo(() => {
    const m = new Map<string, number>();
    guide.steps.forEach((s, i) => s.partIds.forEach((id) => (m.has(id) ? null : m.set(id, i))));
    return m;
  }, [guide]);

  return (
    <div className="flex min-h-0 flex-1 gap-3">
      <div className="flex w-[400px] shrink-0 flex-col gap-3 overflow-hidden">
        <Panel title={guide.title}>
          <div className="flex items-start justify-between gap-3">
            <p className="text-[11.5px] text-dim">
              {source === 'fallback' ? 'Generated deterministically from the part list: stored energy always goes on last.' : source === 'cache' ? 'Recorded example response for this design (hand-authored for offline demos).' : 'Written by Claude from the part list and BOM — check it against the parts in front of you.'}
            </p>
            <div className="flex shrink-0 flex-col items-end gap-1.5">
              <SourceBadge source={source} />
              <button className="btn py-0.5 text-[11px] whitespace-nowrap" onClick={write} disabled={busy} title={aiOk ? 'Claude writes the guide from the part list and BOM' : 'AI is not available — a recorded example is used when there is one'}>
                {busy ? <Spinner size={11} /> : '✦'} {aiOk ? 'Write with Claude' : 'Try AI'}
              </button>
            </div>
          </div>
          {env && !env.ok && <div className="mt-2"><ErrorBox error={`${env.error ?? 'AI unavailable'} — showing the ${recorded ? 'recorded example' : 'guide generated from the part list'}.`} /></div>}
        </Panel>
        <div className="min-h-0 flex-1 space-y-1.5 overflow-auto pr-1">
          {guide.steps.map((s, i) => (
            <button key={i} onClick={() => setStep(i)} className={`block w-full rounded-xl border px-3 py-2 text-left transition ${i === step ? 'border-accent/60 bg-accent/10' : 'border-line bg-panel hover:border-mute/40'}`}>
              <div className="flex items-baseline gap-2">
                <span className={`num text-[11px] ${i <= step ? 'text-accent' : 'text-dim'}`}>{String(i + 1).padStart(2, '0')}</span>
                <span className="text-[13px] font-medium">{s.title}</span>
              </div>
              {i === step && (
                <div className="mt-1 space-y-1.5 pl-6 text-[12px] text-mute">
                  <p className="text-ink/90">{s.text}</p>
                  {s.tools.length > 0 && <p><span className="text-dim">Tools:</span> {s.tools.join(', ')}</p>}
                  {s.partIds.length > 0 && <p className="num text-[11px] text-dim">{s.partIds.join(' · ')}</p>}
                  {s.caution && <p className="rounded-lg border border-warn/40 bg-warn/10 px-2 py-1 text-warn">⚠ {s.caution}</p>}
                </div>
              )}
            </button>
          ))}
        </div>
      </div>
      <div className="relative min-h-0 flex-1 overflow-hidden rounded-2xl border border-line bg-graphite">
        {result?.trace ? (
          <Studio target={null} distanceMarks={false} initial={[0.75, 0.55, 0.85]} lookAt={[0.02, 0.12, 0]} effects={false}>
            <Exploded result={result} meshes={mech.meshes} step={step} firstStep={firstStep} exploded={exploded} highlight={new Set(cur?.partIds ?? [])} />
          </Studio>
        ) : (
          <div className="flex h-full items-center justify-center"><Spinner /></div>
        )}
        <div className="absolute left-3 top-3 flex items-center gap-2">
          <span className="rounded-lg bg-black/50 px-2 py-1 text-[12px] backdrop-blur">Step {step + 1} / {guide.steps.length}</span>
          <button className="btn py-0.5 text-[11px]" onClick={() => setStep(Math.max(0, step - 1))}>‹</button>
          <button className="btn py-0.5 text-[11px]" onClick={() => setStep(Math.min(guide.steps.length - 1, step + 1))}>›</button>
          <button className={`btn py-0.5 text-[11px] ${exploded ? 'border-accent/60' : ''}`} onClick={() => setExploded(!exploded)}>{exploded ? 'Collapse' : 'Explode all'}</button>
        </div>
        <div className="absolute bottom-3 left-3 text-[11px] text-dim">Glowing = this step (slides into place) · faded = already fitted · hidden = later steps</div>
      </div>
    </div>
  );
}

function Exploded({ result, meshes, step, firstStep, exploded, highlight }: { result: SimResult; meshes: Mechanism['meshes']; step: number; firstStep: Map<string, number>; exploded: boolean; highlight: Set<string> }) {
  const placed = useMemo(() => {
    const tr = result.trace!;
    const out: Placed[] = [];
    result.bodies.forEach((b) => {
      const bi = tr.bodyIds.indexOf(b.id);
      if (bi < 0) return;
      const k = bi * 7;
      const bp = new THREE.Vector3(tr.poses[k]!, tr.poses[k + 1]!, tr.poses[k + 2]!);
      const bq = new THREE.Quaternion(tr.poses[k + 3]!, tr.poses[k + 4]!, tr.poses[k + 5]!, tr.poses[k + 6]!);
      for (const p of b.parts) {
        if (p.role === 'payload') continue;
        const pos = new THREE.Vector3(...p.offset).applyQuaternion(bq).add(bp);
        const quat = bq.clone().multiply(new THREE.Quaternion(...p.rotation));
        out.push({ part: p, pos, quat, dir: new THREE.Vector3() });
      }
    });
    const c = out.reduce((s, p) => s.add(p.pos), new THREE.Vector3()).multiplyScalar(1 / Math.max(1, out.length));
    for (const p of out) {
      const d = p.pos.clone().sub(c);
      d.y = Math.max(d.y, 0) + 0.05;
      p.dir = d.normalize().multiplyScalar(0.18);
    }
    return out;
  }, [result]);
  return (
    <group>
      {placed.map((p) => (
        <ExplodedPart key={p.part.id} p={p} meshes={meshes} stepOf={firstStep.get(p.part.id) ?? -1} step={step} exploded={exploded} active={highlight.has(p.part.id)} />
      ))}
    </group>
  );
}

function ExplodedPart({ p, meshes, stepOf, step, exploded, active }: { p: Placed; meshes: Mechanism['meshes']; stepOf: number; step: number; exploded: boolean; active: boolean }) {
  const ref = useRef<THREE.Mesh>(null);
  const mat = useRef<THREE.MeshStandardMaterial>(null);
  const geo = useMemo(() => partGeometry(p.part, meshes), [p.part, meshes]);
  const look = lookFor(p.part);
  const visible = exploded || stepOf <= step;
  // everything except this step's parts is shown as context, faded
  const dim = !exploded && !active;
  const start = useRef(performance.now());
  useEffect(() => {
    start.current = performance.now();
  }, [step, exploded]);
  useFrame(() => {
    if (!ref.current || !mat.current) return;
    const k = Math.min(1, (performance.now() - start.current) / 700);
    const ease = 1 - Math.pow(1 - k, 3);
    // current-step parts fly in from their exploded position; "explode all" pushes everything out
    const amount = exploded ? ease : active ? 1 - ease : 0;
    ref.current.position.copy(p.pos).addScaledVector(p.dir, amount);
    mat.current.emissive.set(active ? '#ff7a2b' : '#000000');
    mat.current.emissiveIntensity = active ? 0.55 + 0.35 * Math.sin(performance.now() / 160) : 0;
  });
  return (
    <mesh ref={ref} geometry={geo} quaternion={p.quat} position={p.pos} visible={visible} castShadow receiveShadow>
      <meshStandardMaterial ref={mat} color={active ? '#ff9a5c' : look.color} metalness={look.metalness} roughness={look.roughness} transparent={dim} opacity={dim ? 0.32 : 1} depthWrite={!dim} />
    </mesh>
  );
}
