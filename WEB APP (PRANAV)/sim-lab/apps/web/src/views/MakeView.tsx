import { Fragment, lazy, Suspense, useMemo, useState } from 'react';
import { Schematic } from '@lab/schema';
import { buildMechanism, planPlates, buildBom, compileControl, generateFirmware, write3MF, writeSTL, zipStore, DEFAULT_FW, type FabPlan, type Bom, type CompiledProgram, type FirmwareConfig, type PlateItem } from '@lab/sim';
import example from '@examples/blanket-launcher/schematic.json';
import { selectedDesign, useLab } from '../lib/store';
import { useResult } from '../lib/hooks';
import { Panel, SourceBadge, Spinner } from '../components/ui';
import { download } from '../lib/download';

const AssemblyPanel = lazy(() => import('./make/AssemblyPanel').then((m) => ({ default: m.AssemblyPanel })));
const HardwareLink = lazy(() => import('./make/HardwareLink').then((m) => ({ default: m.HardwareLink })));

type Sub = 'plates' | 'bom' | 'assembly' | 'code' | 'link';
const SUBS: { id: Sub; label: string }[] = [
  { id: 'plates', label: 'Print plates' },
  { id: 'bom', label: 'Bill of materials' },
  { id: 'assembly', label: 'Assembly guide' },
  { id: 'code', label: 'Control code' },
  { id: 'link', label: 'Hardware link' },
];

export const REVISED_SCHEMATIC = Schematic.parse(example.revised);

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

export function MakeView() {
  useLab((s) => s.selectedId);
  const design = selectedDesign();
  const meshes = useLab((s) => s.meshes);
  const sub = useLab((s) => s.makeTab) as Sub;
  const setSub = useLab((s) => s.setMakeTab);
  const [fw, setFw] = useState<FirmwareConfig>(DEFAULT_FW);
  const mech = useMemo(() => buildMechanism(design, meshes), [design, meshes]);
  const plan = useMemo(() => planPlates(mech), [mech]);
  const bom = useMemo(() => buildBom(mech, REVISED_SCHEMATIC), [mech]);
  const prog = useMemo(() => compileControl(mech, REVISED_SCHEMATIC, fw), [mech, fw]);
  const { result } = useResult(design.id);

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex rounded-lg border border-line p-0.5">
          {SUBS.map((s) => (
            <button key={s.id} onClick={() => setSub(s.id)} className={`rounded-md px-3 py-1 text-[12px] ${sub === s.id ? 'bg-panel2 text-ink' : 'text-mute hover:text-ink'}`}>
              {s.label}
            </button>
          ))}
        </div>
        <div className="ml-auto flex flex-wrap items-center gap-4 text-[12px]">
          <span className="text-mute">
            Making <b className="text-ink">{design.label} {design.name}</b>
          </span>
          <Stat k="plates" v={String(plan.plates.length)} />
          <Stat k="filament" v={`${(plan.mass * 1000).toFixed(0)} g`} src="simulated" title="Mass from the part geometry, infill and wall model — the same number the simulator uses" />
          <Stat k="print time" v={`${plan.hours.toFixed(1)} h`} title={`Estimate at ${plan.printer.gramsPerHour} g/h plus ${(plan.printer.plateOverheadH * 60).toFixed(0)} min per plate`} />
          <Stat k="parts cost" v={`$${bom.total.toFixed(0)}`} title="Typical hobby retail prices — estimates, not quotes" />
        </div>
      </div>
      <div className="flex min-h-0 flex-1 flex-col">
        {sub === 'plates' && <Plates plan={plan} designLabel={`${design.label}-${slug(design.name)}`} />}
        {sub === 'bom' && <BomTable bom={bom} name={`${design.label}-${slug(design.name)}`} />}
        <Suspense fallback={<div className="flex flex-1 items-center justify-center"><Spinner /></div>}>
          {sub === 'assembly' && <AssemblyPanel design={design} mech={mech} plan={plan} bom={bom} result={result} />}
          {sub === 'link' && <HardwareLink design={design} prog={prog} result={result} />}
        </Suspense>
        {sub === 'code' && <Firmware prog={prog} fw={fw} setFw={setFw} meta={{ title: `${design.label} ${design.name} — launcher control`, designId: design.id, label: `${design.label} ${design.name}` }} />}
      </div>
    </div>
  );
}

function Stat({ k, v, src, title }: { k: string; v: string; src?: 'simulated'; title?: string }) {
  return (
    <span className="flex items-baseline gap-1.5" title={title}>
      <span className="label">{k}</span>
      <span className="num text-[13px] text-ink">{v}</span>
      {src ? <SourceBadge source={src} /> : <span className="text-[10px] text-dim">est.</span>}
    </span>
  );
}

// ------------------------------------------------------------------ plates
const MAT_COLOR: Record<string, string> = { PLA: '#ff6a2b', PETG: '#6cb6ff', TPU: '#b69cff', ABS: '#f2c14e' };

function Plates({ plan, designLabel }: { plan: FabPlan; designLabel: string }) {
  const [hover, setHover] = useState<PlateItem | null>(null);
  const all = () =>
    download(
      `${designLabel}-plates.zip`,
      zipStore(plan.plates.map((p) => ({ name: `${designLabel}-plate-${p.index + 1}.3mf`, data: write3MF(p.items.map((i) => ({ name: i.key, mesh: i.mesh }))) }))),
      'application/zip',
    );
  return (
    <div className="flex min-h-0 flex-1 gap-3">
      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-auto">
        <div className="flex flex-wrap gap-3">
          {plan.plates.map((p) => (
            <Panel
              key={p.index}
              title={`Plate ${p.index + 1}`}
              right={
                <span className="flex items-center gap-2 text-[11px] text-mute">
                  <span className="num">{(p.mass * 1000).toFixed(0)} g · {p.hours.toFixed(1)} h · {(p.fill * 100).toFixed(0)}% bed</span>
                  <button className="btn py-0.5 text-[11px]" onClick={() => download(`${designLabel}-plate-${p.index + 1}.3mf`, write3MF(p.items.map((i) => ({ name: i.key, mesh: i.mesh }))), 'model/3mf')}>
                    3MF
                  </button>
                </span>
              }
            >
              <PlateSvg plate={p.items} bed={plan.printer.bed[0]} onHover={setHover} hover={hover} />
            </Panel>
          ))}
        </div>
      </div>
      <div className="flex w-[340px] shrink-0 flex-col gap-3 overflow-auto">
        <Panel title={plan.printer.name} right={<button className="btn btn-primary py-1 text-[12px]" onClick={all}>Download all plates (.zip)</button>}>
          <div className="space-y-1 text-[12px] text-mute">
            <p>Each part is laid flat on its largest face (short rods stand on end), then shelf-packed onto a {(plan.printer.bed[0] * 1000).toFixed(0)} mm bed with an 8 mm margin. Parts longer than the bed are split.</p>
            <p className="text-dim">3MF in millimetres, one object per part. Open in Bambu Studio / PrusaSlicer / Cura.</p>
          </div>
        </Panel>
        {plan.warnings.length > 0 && (
          <Panel title="Needs your attention">
            <ul className="space-y-1.5 text-[12px]">
              {plan.warnings.map((w) => (
                <li key={w} className="flex gap-2"><span className="text-warn">●</span><span>{w}</span></li>
              ))}
            </ul>
          </Panel>
        )}
        <Panel title={hover ? hover.name : 'Parts'} right={hover ? <SourceBadge source="simulated" /> : undefined}>
          {hover ? (
            <div className="space-y-1 text-[12px]">
              <Row k="piece" v={hover.segment ? `${hover.segment[0]} of ${hover.segment[1]}` : 'whole part'} />
              <Row k="material" v={hover.material} />
              <Row k="size" v={`${(hover.w * 1000).toFixed(0)} × ${(hover.d * 1000).toFixed(0)} × ${(hover.h * 1000).toFixed(0)} mm`} />
              <Row k="mass" v={`${(hover.mass * 1000).toFixed(1)} g`} />
              <Row k="print time" v={`${hover.hours.toFixed(1)} h (est.)`} />
              <Row k="up axis" v={`part ${hover.up}${hover.rotZ ? `, rotated ${hover.rotZ}°` : ''}`} />
              {hover.notes.map((n) => <p key={n} className="text-mute">{n}</p>)}
              <button className="btn mt-1 py-0.5 text-[11px]" onClick={() => download(`${hover.key.replace('#', '-')}.stl`, writeSTL(hover.mesh, hover.name), 'model/stl')}>Download STL</button>
            </div>
          ) : (
            <div className="max-h-[300px] space-y-0.5 overflow-auto text-[12px]">
              {plan.plates.flatMap((p) => p.items.map((i) => (
                <button key={i.key} className="flex w-full items-center justify-between rounded px-1 py-0.5 text-left hover:bg-panel2" onMouseEnter={() => setHover(i)}>
                  <span className="truncate">{i.name}{i.segment ? ` (${i.segment[0]}/${i.segment[1]})` : ''}</span>
                  <span className="num text-mute">P{p.index + 1} · {(i.mass * 1000).toFixed(0)} g</span>
                </button>
              )))}
            </div>
          )}
        </Panel>
      </div>
    </div>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex justify-between gap-3">
      <span className="text-mute">{k}</span>
      <span className="num text-right">{v}</span>
    </div>
  );
}

function PlateSvg({ plate, bed, onHover, hover }: { plate: PlateItem[]; bed: number; onHover: (i: PlateItem | null) => void; hover: PlateItem | null }) {
  const S = 300 / bed;
  const shapes = useMemo(
    () =>
      plate.map((it) => {
        const P = it.mesh.positions, I = it.mesh.indices;
        const polys: string[] = [];
        const shade: number[] = [];
        for (let t = 0; t < I.length; t += 3) {
          const a = I[t]! * 3, b = I[t + 1]! * 3, c = I[t + 2]! * 3;
          const ux = P[b]! - P[a]!, uy = P[b + 1]! - P[a + 1]!, vx = P[c]! - P[a]!, vy = P[c + 1]! - P[a + 1]!;
          const nz = ux * vy - uy * vx;
          if (nz <= 1e-12) continue; // upward-facing only
          polys.push(`${P[a]! * S},${(bed - P[a + 1]!) * S} ${P[b]! * S},${(bed - P[b + 1]!) * S} ${P[c]! * S},${(bed - P[c + 1]!) * S}`);
          shade.push(((P[a + 2]! + P[b + 2]! + P[c + 2]!) / 3 / Math.max(it.h, 1e-6)));
        }
        return { it, polys, shade };
      }),
    [plate, bed, S],
  );
  return (
    <svg width={300} height={300} className="block rounded-lg" style={{ background: 'repeating-linear-gradient(0deg,#1a1e24 0 1px,transparent 1px 30px),repeating-linear-gradient(90deg,#1a1e24 0 1px,transparent 1px 30px),#101317' }} onMouseLeave={() => onHover(null)}>
      <rect x={0.5} y={0.5} width={299} height={299} rx={8} fill="none" stroke="#2a3038" />
      {shapes.map(({ it, polys, shade }) => {
        const col = MAT_COLOR[it.material] ?? '#c9ced6';
        const on = hover?.key === it.key;
        return (
          <g key={it.key} onMouseEnter={() => onHover(it)} style={{ cursor: 'pointer' }}>
            {polys.map((p, k) => (
              <polygon key={k} points={p} fill={col} fillOpacity={0.35 + 0.55 * shade[k]!} stroke={col} strokeOpacity={0.15} strokeWidth={0.4} />
            ))}
            {on && <rect x={it.x * S - 2} y={(bed - it.y - it.d) * S - 2} width={it.w * S + 4} height={it.d * S + 4} fill="none" stroke="#fff" strokeDasharray="4 3" rx={3} />}
          </g>
        );
      })}
    </svg>
  );
}

// ------------------------------------------------------------------ BOM
const CAT_LABEL: Record<string, string> = { printed: 'Printed', mechanical: 'Bought mechanical', energy: 'Energy storage', fastener: 'Fasteners & bearings', electronics: 'Electronics (from the schematic)', payload: 'Payload' };

function BomTable({ bom, name }: { bom: Bom; name: string }) {
  const csv = () =>
    download(
      `${name}-bom.csv`,
      ['category,item,spec,qty,unit_usd,line_usd,basis,refs', ...bom.lines.map((l) => [l.category, l.item, l.spec, l.qty, l.unitCost.toFixed(2), (l.qty * l.unitCost).toFixed(2), l.basis, l.refs.join(' ')].map((v) => `"${String(v).replace(/"/g, '""')}"`).join(','))].join('\n'),
      'text/csv',
    );
  const cats = [...new Set(bom.lines.map((l) => l.category))];
  return (
    <Panel className="flex min-h-0 flex-1 flex-col" title="Bill of materials" right={<span className="flex items-center gap-3"><span className="num text-[13px]">${bom.total.toFixed(2)} total</span><button className="btn py-1 text-[12px]" onClick={csv}>Download CSV</button></span>}>
      <div className="min-h-0 flex-1 overflow-auto">
        <table className="w-full text-[12px]">
          <thead className="sticky top-0 bg-panel text-left text-mute">
            <tr>
              <th className="py-1 font-normal">Item</th>
              <th className="font-normal">Spec</th>
              <th className="text-right font-normal">Qty</th>
              <th className="text-right font-normal">Each</th>
              <th className="text-right font-normal">Line</th>
              <th className="pl-4 font-normal">Basis</th>
            </tr>
          </thead>
          <tbody>
            {cats.map((c) => (
              <Fragment key={c}>
                <tr>
                  <td colSpan={6} className="label pt-3 pb-1 text-accent">{CAT_LABEL[c]} <span className="text-dim">· ${bom.lines.filter((l) => l.category === c).reduce((s, l) => s + l.qty * l.unitCost, 0).toFixed(2)}</span></td>
                </tr>
                {bom.lines.filter((l) => l.category === c).map((l) => (
                  <tr key={l.key} className="border-t border-line/60">
                    <td className="py-1 pr-3">{l.item}</td>
                    <td className="pr-3 text-mute">{l.spec}</td>
                    <td className="num text-right">{l.qty}</td>
                    <td className="num text-right text-mute">${l.unitCost.toFixed(2)}</td>
                    <td className="num text-right">${(l.qty * l.unitCost).toFixed(2)}</td>
                    <td className="pl-4 text-[11px] text-dim">{l.basis}</td>
                  </tr>
                ))}
              </Fragment>
            ))}
          </tbody>
        </table>
        <ul className="mt-3 space-y-0.5 text-[11.5px] text-dim">
          {bom.notes.map((n) => <li key={n}>{n}</li>)}
          <li>Printed masses are simulated from the geometry (wall + infill model); everything bought comes from the design and the revised schematic.</li>
        </ul>
      </div>
    </Panel>
  );
}

// ------------------------------------------------------------------ firmware
const KW = /\b(const|void|bool|float|int|char|uint8_t|uint16_t|uint32_t|int16_t|int32_t|enum|switch|case|break|return|if|else|while|for|default|true|false|sizeof)\b/g;

function Firmware({ prog, fw, setFw, meta }: { prog: CompiledProgram; fw: FirmwareConfig; setFw: (f: FirmwareConfig) => void; meta: { title: string; designId: string; label: string } }) {
  const code = useMemo(() => generateFirmware(prog, meta), [prog, meta.title, meta.designId, meta.label]); // eslint-disable-line react-hooks/exhaustive-deps
  const lines = code.split('\n');
  const [copied, setCopied] = useState(false);
  const num = (k: keyof FirmwareConfig, label: string, min: number, max: number, unit: string) => (
    <label className="flex items-center justify-between gap-2 text-[12px]">
      <span className="text-mute">{label}</span>
      <span className="flex items-center gap-1">
        <input type="number" className="num w-16 rounded border border-line bg-panel2 px-1.5 py-0.5 text-right" min={min} max={max} value={fw[k] as number} onChange={(e) => setFw({ ...fw, [k]: Math.max(min, Math.min(max, Number(e.target.value) || 0)) })} />
        <span className="w-6 text-dim">{unit}</span>
      </span>
    </label>
  );
  return (
    <div className="flex min-h-0 flex-1 gap-3">
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl border border-line bg-[#0a0c0f]">
        <div className="flex items-center justify-between border-b border-line px-3 py-2">
          <span className="num text-[12px] text-mute">{meta.designId}-launcher.ino · {lines.length} lines</span>
          <span className="flex gap-2">
            <button className="btn py-0.5 text-[11px]" onClick={() => { void navigator.clipboard.writeText(code); setCopied(true); setTimeout(() => setCopied(false), 1200); }}>{copied ? 'Copied' : 'Copy'}</button>
            <button className="btn btn-primary py-0.5 text-[11px]" onClick={() => download(`${meta.designId}-launcher.ino`, code, 'text/plain')}>Download .ino</button>
          </span>
        </div>
        <pre className="num min-h-0 flex-1 overflow-auto p-3 text-[11.5px] leading-[1.55]">
          {lines.map((l, i) => {
            const ci = l.indexOf('//');
            const isComment = /^\s*(\/\*|\*)/.test(l);
            const [codePart, comment] = isComment ? ['', l] : ci >= 0 ? [l.slice(0, ci), l.slice(ci)] : [l, ''];
            return (
              <div key={i} className="flex">
                <span className="w-9 shrink-0 select-none pr-3 text-right text-dim/60">{i + 1}</span>
                <span>
                  {codePart.split(KW).map((seg, k) => (k % 2 ? <span key={k} className="text-ai">{seg}</span> : <span key={k} className={/^#include/.test(seg) ? 'text-measured' : ''}>{seg}</span>))}
                  {comment && <span className="text-dim">{comment}</span>}
                </span>
              </div>
            );
          })}
        </pre>
      </div>
      <div className="flex w-[340px] shrink-0 flex-col gap-3 overflow-auto">
        <Panel title="Generated from" right={<span className="text-[10px] text-dim">deterministic — no AI</span>}>
          <p className="text-[12px] text-mute">The design’s control program (the same one the simulator runs) compiled to a state machine, with pins read from the revised schematic. The Hardware link runs this exact state table on a virtual device.</p>
        </Panel>
        <Panel title="States">
          <div className="space-y-1.5 text-[12px]">
            {prog.states.map((s) => (
              <div key={s.cName} className="rounded-lg border border-line px-2 py-1">
                <div className="flex items-center justify-between">
                  <span className="num">{s.name}</span>
                  {s.builtin && <span className="text-[10px] text-dim">safety</span>}
                </div>
                <div className="text-[11px] text-mute">
                  {s.actions.length ? s.actions.map((a) => (a.kind === 'servo' ? `servo → ${a.deg}` : a.kind === 'motor' ? `motor ${a.channel} ${a.duty}` : a.kind === 'valve' ? `valve ${a.on ? 'open' : 'closed'}` : `cutter ${a.ms} ms`)).join(', ') : 'no actions'}
                  {s.transitions.map((t) => <div key={t.to}>→ {t.to} after {t.afterMs} ms{t.note ? ` (${t.note})` : ''}</div>)}
                  {s.cName === 'ST_SAFE' && <div>entered on ABORT or tilt &gt; {fw.tiltAbortDeg}°</div>}
                </div>
              </div>
            ))}
          </div>
        </Panel>
        <Panel title="Tuning">
          <div className="space-y-1.5">
            {num('servoHoldDeg', 'Servo hold angle', 0, 180, '°')}
            {num('servoReleaseDeg', 'Servo release angle', 0, 180, '°')}
            {num('tiltAbortDeg', 'Tilt abort', 5, 80, '°')}
            {num('telemetryMs', 'Telemetry period', 10, 1000, 'ms')}
          </div>
        </Panel>
        <Panel title="Pins (from the schematic)">
          <div className="grid grid-cols-2 gap-x-3 gap-y-0.5 text-[12px]">
            {Object.entries(prog.pins).filter(([, v]) => v !== null && v !== false).map(([k, v]) => (
              <div key={k} className="flex justify-between"><span className="text-mute">{k}</span><span className="num">{v === true ? 'I²C' : String(v)}</span></div>
            ))}
          </div>
        </Panel>
        {(
          <Panel title="Check before flashing">
            <ul className="space-y-1.5 text-[12px]">
              {prog.warnings.map((w) => <li key={w} className="flex gap-2"><span className="text-warn">●</span><span>{w}</span></li>)}
              <li className="flex gap-2"><span className="text-warn">●</span><span>Not yet compiled or run on a board in this session. First power-up: arm uncocked, band removed.</span></li>
            </ul>
          </Panel>
        )}
      </div>
    </div>
  );
}
