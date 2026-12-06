import { useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { Schematic, type SchematicComponent, type SchematicIssue } from '@lab/schema';
import { MCU_PROFILES, buildNetlist, checkSchematic, findRails, mcuProfile, simulatePower, type CheckContext } from '@lab/sim';
import example from '@examples/blanket-launcher/schematic.json';
import { selectedDesign, useLab } from '../lib/store';
import { useResult } from '../lib/hooks';
import { Panel, LineChart, SourceBadge, ErrorBox, Spinner, Empty } from '../components/ui';
import type { SchematicAiReview } from '@lab/schema';

type Layout = Record<string, [number, number]>;
const EXAMPLES: Record<string, Schematic> = { asBuilt: Schematic.parse(example.asBuilt), revised: Schematic.parse(example.revised) };
const BASE_LAYOUT = example.layout as unknown as Layout;

const TYPE_COLOR: Record<string, string> = {
  mcu: '#1f6f4a', battery: '#2c5fa8', regulator: '#6b4fa8', 'motor-driver': '#8a4b1c', 'dc-motor': '#5b626d', servo: '#2b2d33', imu: '#1d4f6b', switch: '#3a414c', fuse: '#7a5a1c', capacitor: '#3a414c', resistor: '#3a414c', led: '#2f6b2f', diode: '#3a414c', sensor: '#1d4f6b', encoder: '#1d4f6b', connector: '#3a414c', other: '#3a414c',
};

export function SchematicView() {
  const [which, setWhich] = useState<'asBuilt' | 'revised' | 'custom'>('asBuilt');
  const [custom, setCustom] = useState<Schematic | null>(null);
  const [editing, setEditing] = useState(false);
  const [hover, setHover] = useState<{ net?: string; refs?: string[] } | null>(null);
  const [focus, setFocus] = useState<SchematicIssue | null>(null);
  const [ai, setAi] = useState<{ busy: boolean; review?: SchematicAiReview; origin?: string; error?: string } | null>(null);
  const s = which === 'custom' && custom ? custom : EXAMPLES[which === 'custom' ? 'asBuilt' : which]!;

  // simulation context from the selected design
  useLab((st) => st.selectedId);
  const design = selectedDesign();
  const { result } = useResult(design.id);
  const ctx: CheckContext = useMemo(() => {
    const ch = result?.trace?.channels;
    const peak = (a?: Float32Array) => (a ? a.reduce((m, v) => Math.max(m, Math.abs(v)), 0) : 0);
    return {
      latchLoad: ch?.latchLoad ? peak(ch.latchLoad) : undefined,
      latchFriction: design.params.latchFriction,
      latchPinRadius: 0.003,
      motorPeakCurrent: design.concept === 'flywheel' || design.concept === 'cam' ? peak(ch?.motorCurrent) : undefined,
      designLabel: `${design.label} ${design.name}`,
    };
  }, [result, design]);
  const report = useMemo(() => checkSchematic(s, ctx), [s, ctx]);
  const power = useMemo(() => simulatePower(s), [s]);
  const errors = report.issues.filter((i) => i.severity === 'error').length;
  const warns = report.issues.filter((i) => i.severity === 'warning').length;
  const lit = new Set(focus?.refs ?? hover?.refs ?? []);


  return (
    <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 overflow-y-auto lg:grid-cols-[minmax(0,1fr)_430px] lg:overflow-hidden">
      <div className="flex min-h-0 flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-lg border border-line p-0.5">
            {([['asBuilt', 'As built (V1 car)'], ['revised', 'Revised wiring'], ['custom', 'Your netlist']] as const).map(([k, l]) => (
              <button key={k} disabled={k === 'custom' && !custom} onClick={() => { setWhich(k); setFocus(null); }} className={`rounded-md px-3 py-1 text-[12px] disabled:opacity-40 ${which === k ? 'bg-panel2 text-ink' : 'text-mute'}`}>{l}</button>
            ))}
          </div>
          <button className="btn py-1" onClick={() => setEditing(!editing)}>{editing ? 'Close editor' : 'Edit netlist'}</button>
          <span className="ml-auto flex items-center gap-2 text-[12px]">
            <span className={errors ? 'text-bad' : 'text-good'}>{errors} error{errors === 1 ? '' : 's'}</span>
            <span className={warns ? 'text-warn' : 'text-mute'}>{warns} warning{warns === 1 ? '' : 's'}</span>
          </span>
        </div>
        {ai?.error && <ErrorBox error={ai.error} />}
        {ai?.review && (
          <div className="rounded-xl border border-ai/30 bg-ai/5 px-3 py-2 text-[12px] text-ink">
            <SourceBadge source={ai.origin === 'cache' ? 'cache' : 'ai_estimate'} /> <span className="ml-1">{ai.review.summary}</span>
          </div>
        )}
        <div className="relative min-h-0 flex-1 overflow-hidden rounded-2xl border border-line bg-[#0e1115]">
          {!editing && <div className="pointer-events-none absolute bottom-2 right-3 z-10 text-[10px] text-dim">scroll to zoom · drag to pan · double-click to fit · hover a wire or a finding</div>}
          {editing ? (
            <NetlistEditor value={s} onApply={(v) => { setCustom(v); setWhich('custom'); setEditing(false); }} />
          ) : (
            <SchematicDrawing key={which} s={s} layout={BASE_LAYOUT} lit={lit} hoverNet={hover?.net} onHover={setHover} rails={report.rails.map((r) => r.net)} />
          )}
        </div>
        <Panel title="Power-rail transient · firing sequence" right={<><SourceBadge source="simulated" /><span className="text-[10px] text-dim">lumped source-resistance + bulk-cap model</span></>} className="h-[196px] shrink-0 overflow-hidden">
          <LineChart
            height={128}
            xLabel="time (s)"
            yLabel="V"
            series={[
              ...power.rails.filter((r) => r.nominal <= 6).map((r, i) => ({ name: `${r.net} (min ${r.minV.toFixed(2)} V)`, x: power.t, y: r.v, color: ['#ff6a2b', '#6cb6ff', '#43d08a'][i % 3]! })),
              ...power.mcuSupply.map((m) => ({ name: `${m.ref} safe-clock limit`, x: [0, power.t[power.t.length - 1]!], y: [m.vSafe, m.vSafe], color: '#ff4d5e', dashed: true })),
            ]}
            yRange={[0, 6]}
            markers={power.events.filter((e) => e.label).map((e) => ({ x: e.t, label: e.label! }))}
          />
        </Panel>
      </div>
      <div className="flex min-h-0 flex-col gap-3 overflow-y-auto [&>*]:shrink-0">
        {power.mcuSupply.map((m) => (
          <div key={m.ref} className={`rounded-xl border px-3 py-2.5 ${m.minV < m.vSafe ? 'border-bad/40 bg-bad/10' : 'border-good/30 bg-good/5'}`}>
            <div className="flex items-center justify-between">
              <span className={`text-[13px] font-medium ${m.minV < m.vSafe ? 'text-bad' : 'text-good'}`}>{m.minV < m.vSafe ? `${m.ref} supply sags to ${m.minV.toFixed(2)} V when the latch fires` : `${m.ref} supply holds ${m.minV.toFixed(2)} V through the firing sequence`}</span>
              <SourceBadge source="simulated" />
            </div>
            <p className="mt-1 text-[11.5px] leading-snug text-mute">
              {m.minV < m.vSafe
                ? `Below the ${m.vSafe} V needed for 16 MHz for ${m.unsafeMs.toFixed(0)} ms — expect a reset or corrupted motor commands right at release. Matches the V1 field note: servo twitch and erratic drive after firing.`
                : 'The microcontroller stays inside its safe operating area.'}
            </p>
          </div>
        ))}
        <Panel title={`Findings · ${s.name}`}>
          <div className="space-y-1.5">
            {report.issues.map((i) => (
              <motion.button
                layout
                key={i.id}
                onClick={() => setFocus(focus?.id === i.id ? null : i)}
                onMouseEnter={() => setHover({ refs: i.refs })}
                onMouseLeave={() => setHover(null)}
                className={`w-full rounded-lg border px-2.5 py-2 text-left transition ${focus?.id === i.id ? 'border-accent/60 bg-accent/5' : 'border-line hover:border-[#3a414c]'}`}
              >
                <div className="flex items-start gap-2">
                  <span className={`mt-0.5 rounded px-1 text-[9.5px] font-semibold uppercase ${i.severity === 'error' ? 'bg-bad/20 text-bad' : i.severity === 'warning' ? 'bg-warn/20 text-warn' : 'bg-measured/20 text-measured'}`}>{i.severity}</span>
                  <span className="flex-1 text-[12px] text-ink">{i.title}</span>
                  <SourceBadge source={i.source === 'rule' ? 'rule' : i.source === 'simulated' ? 'simulated' : 'ai_estimate'} />
                </div>
                {focus?.id === i.id && (
                  <div className="mt-1.5 space-y-1 text-[11.5px] leading-snug">
                    <p className="text-mute">{i.detail}</p>
                    <p className="text-ink"><span className="text-accent">Fix → </span>{i.fix}</p>
                  </div>
                )}
              </motion.button>
            ))}
            {!report.issues.length && <Empty>No issues found.</Empty>}
          </div>
          {report.passed.length > 0 && (
            <ul className="mt-3 space-y-0.5 text-[11px] text-mute">
              {report.passed.map((p) => <li key={p}><span className="text-good">✓</span> {p}</li>)}
            </ul>
          )}
          <p className="mt-2 text-[10.5px] text-dim">Simulation-linked checks use {design.label}'s twin ({ctx.latchLoad ? `peak latch load ${ctx.latchLoad.toFixed(0)} N` : 'no latch load yet'}). Select another iteration to re-check against its loads.</p>
        </Panel>
        <Panel title="Current budget by rail">
          <table className="w-full text-[11.5px]">
            <thead><tr className="text-left text-[10px] uppercase tracking-wider text-dim"><th className="font-normal">Rail</th><th className="font-normal">Source</th><th className="text-right font-normal">Run</th><th className="text-right font-normal">Peak</th><th className="text-right font-normal">Limit</th></tr></thead>
            <tbody>
              {dedupeRails(report.rails).map((r) => {
                const l = report.loads.filter((x) => x.rail === r.net);
                const peak = l.reduce((a, x) => a + x.peak, 0), run = l.reduce((a, x) => a + x.run, 0);
                return (
                  <tr key={r.net} className="border-t border-line/60" onMouseEnter={() => setHover({ net: r.net })} onMouseLeave={() => setHover(null)}>
                    <td className="py-1 text-ink">{r.net} <span className="text-dim">{r.voltage.toFixed(1)} V</span></td>
                    <td className="py-1 text-mute">{r.source}{r.sourceKind === 'mcu-regulator' ? ' (on-board)' : ''}</td>
                    <td className="num py-1 text-right text-mute">{run.toFixed(2)} A</td>
                    <td className={`num py-1 text-right ${peak > r.iMax ? 'text-bad' : 'text-ink'}`}>{peak.toFixed(2)} A</td>
                    <td className="num py-1 text-right text-dim">{r.iMax.toFixed(1)} A</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Panel>
        <PinMap s={s} />
      </div>
    </div>
  );
}

function dedupeRails<T extends { group: string; net: string }>(rails: T[]) {
  const seen = new Set<string>();
  return rails.filter((r) => (seen.has(r.group) ? false : (seen.add(r.group), true)));
}

function PinMap({ s }: { s: Schematic }) {
  const nl = useMemo(() => buildNetlist(s), [s]);
  const mcu = s.components.find((c) => c.type === 'mcu');
  if (!mcu) return null;
  const p = mcuProfile(mcu);
  const servoUsed = s.components.some((c) => c.type === 'servo');
  return (
    <Panel title={`Pin map · ${p.name}`}>
      <div className="grid grid-cols-2 gap-x-3 gap-y-0.5 text-[11px]">
        {mcu.pins.filter((x) => /^[DA]\d+$/.test(x)).map((pin) => {
          const n = nl.pinNet.get(`${mcu.ref}.${pin}`);
          const others = n ? (nl.nets.get(n) ?? []).filter((x) => !x.startsWith(`${mcu.ref}.`)) : [];
          const tags = [p.pwm.includes(pin) ? (servoUsed && p.servoTimerPins.includes(pin) ? 'PWM×' : 'PWM') : '', p.interrupts.includes(pin) ? 'INT' : '', pin === p.i2c.sda ? 'SDA' : pin === p.i2c.scl ? 'SCL' : '', p.analogOnly.includes(pin) ? 'AIN' : ''].filter(Boolean);
          return (
            <div key={pin} className="flex items-center gap-1.5 border-b border-line/40 py-0.5">
              <span className={`num w-7 ${n ? 'text-ink' : 'text-dim'}`}>{pin}</span>
              <span className="flex gap-0.5">{tags.map((t) => <span key={t} className={`rounded px-0.5 text-[8.5px] ${t === 'PWM×' ? 'bg-bad/20 text-bad' : 'bg-panel2 text-dim'}`}>{t}</span>)}</span>
              <span className="ml-auto truncate text-mute" title={others.join(', ')}>{others.join(', ') || '—'}</span>
            </div>
          );
        })}
      </div>
      <p className="mt-2 text-[10px] text-dim">PWM× = loses PWM when the Servo library is running (Timer1). Profiles: {Object.values(MCU_PROFILES).map((x) => x.name).join('; ')}.</p>
    </Panel>
  );
}

// ---------------------------------------------------------------- drawing

interface Box { c: SchematicComponent; x: number; y: number; w: number; h: number; left: string[]; right: string[] }

function boxes(s: Schematic, layout: Layout): Box[] {
  let auto = 0;
  return s.components.map((c) => {
    const half = Math.ceil(c.pins.length / 2);
    const left = c.pins.length <= 2 ? [c.pins[0]!] : c.pins.slice(0, half);
    const right = c.pins.length <= 2 ? c.pins.slice(1) : c.pins.slice(half);
    const w = c.type === 'mcu' ? 150 : c.pins.length > 6 ? 130 : 108;
    const h = Math.max(left.length, right.length) * 14 + 30;
    const pos = layout[c.ref] ?? [40 + (auto % 5) * 200, 620 + Math.floor(auto++ / 5) * 140];
    return { c, x: pos[0], y: pos[1], w, h, left, right };
  });
}

function pinXY(b: Box, pin: string): [number, number] {
  const li = b.left.indexOf(pin);
  if (li >= 0) return [b.x, b.y + 30 + li * 14];
  const ri = b.right.indexOf(pin);
  return [b.x + b.w, b.y + 30 + Math.max(0, ri) * 14];
}

function netColor(name: string, rails: string[]) {
  if (/^GND/.test(name)) return '#7b8494';
  if (rails.includes(name) || /^(V|5V|3V3)/.test(name)) return '#ff5d5d';
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) % 360;
  return `hsl(${h} 70% 62%)`;
}

function SchematicDrawing({ s, layout, lit, hoverNet, onHover, rails }: { s: Schematic; layout: Layout; lit: Set<string>; hoverNet?: string; onHover: (h: { net?: string; refs?: string[] } | null) => void; rails: string[] }) {
  const bs = useMemo(() => boxes(s, layout), [s, layout]);
  const byRef = new Map(bs.map((b) => [b.c.ref, b]));
  const W = Math.max(1100, ...bs.map((b) => b.x + b.w + 60)), H = Math.max(600, ...bs.map((b) => b.y + b.h + 40));
  const allRails = useMemo(() => findRails(s).map((r) => r.net), [s]);
  // fit to content, then wheel-zoom / drag-pan
  const minX = Math.min(...bs.map((b) => b.x)) - 50, minY = Math.min(...bs.map((b) => b.y)) - 30;
  const [vb, setVb] = useState<[number, number, number, number] | null>(null);
  const view = vb ?? [minX, minY, W - minX, H - minY];
  const drag = useRef<{ x: number; y: number; vb: [number, number, number, number] } | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const toWorld = (e: { clientX: number; clientY: number }) => {
    const r = svgRef.current!.getBoundingClientRect();
    const k = Math.max(view[2] / r.width, view[3] / r.height);
    const ox = view[0] + view[2] / 2 - (r.width * k) / 2, oy = view[1] + view[3] / 2 - (r.height * k) / 2;
    return { x: ox + (e.clientX - r.left) * k, y: oy + (e.clientY - r.top) * k, k };
  };
  return (
    <svg
      ref={svgRef}
      viewBox={view.join(' ')}
      className="h-full w-full cursor-grab active:cursor-grabbing"
      onWheel={(e) => { const p = toWorld(e); const f = Math.exp(e.deltaY * 0.0015); setVb([p.x - (p.x - view[0]) * f, p.y - (p.y - view[1]) * f, view[2] * f, view[3] * f]); }}
      onPointerDown={(e) => { drag.current = { x: e.clientX, y: e.clientY, vb: view }; (e.target as Element).setPointerCapture?.(e.pointerId); }}
      onPointerMove={(e) => { const d = drag.current; if (!d) return; const k = toWorld(e).k; setVb([d.vb[0] - (e.clientX - d.x) * k, d.vb[1] - (e.clientY - d.y) * k, d.vb[2], d.vb[3]]); }}
      onPointerUp={() => { drag.current = null; }}
      onDoubleClick={() => setVb(null)}
    >
      <defs>
        <pattern id="dots" width="20" height="20" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r="0.8" fill="#1c2027" /></pattern>
      </defs>
      <rect x={-5000} y={-5000} width={12000} height={12000} fill="url(#dots)" />
      {s.nets.map((n) => {
        const pts = n.nodes.map((nd) => { const [ref, ...pin] = nd.split('.'); const b = byRef.get(ref!); return b ? { p: pinXY(b, pin.join('.')), side: b.left.includes(pin.join('.')) ? -1 : 1 } : null; }).filter((x): x is NonNullable<typeof x> => !!x);
        if (pts.length < 2) return null;
        const col = netColor(n.name, [...rails, ...allRails]);
        const hot = hoverNet === n.name;
        const jx = pts.reduce((a, q) => a + q.p[0] + q.side * 16, 0) / pts.length;
        const jy = pts.reduce((a, q) => a + q.p[1], 0) / pts.length;
        const d = pts.map((q) => { const sx = q.p[0] + q.side * 16; return `M${q.p[0]},${q.p[1]} H${sx} V${jy} H${jx}`; }).join(' ');
        return (
          <g key={n.name} onMouseEnter={() => onHover({ net: n.name, refs: [...new Set(n.nodes.map((x) => x.split('.')[0]!))] })} onMouseLeave={() => onHover(null)} className="cursor-pointer">
            <path d={d} fill="none" stroke="transparent" strokeWidth={10} />
            <path d={d} fill="none" stroke={col} strokeWidth={hot ? 2.6 : 1.4} strokeOpacity={hoverNet && !hot ? 0.25 : 0.9} strokeLinejoin="round" />
            {pts.length > 2 && <circle cx={jx} cy={jy} r={3} fill={col} />}
            <text x={jx + 4} y={jy - 4} fontSize="9.5" fill={col} opacity={hot ? 1 : 0.75} className="num">{n.name}</text>
          </g>
        );
      })}
      {bs.map((b) => {
        const on = lit.has(b.c.ref);
        return (
          <g key={b.c.ref} onMouseEnter={() => onHover({ refs: [b.c.ref] })} onMouseLeave={() => onHover(null)}>
            {on && <rect x={b.x - 5} y={b.y - 5} width={b.w + 10} height={b.h + 10} rx={12} fill="none" stroke="#ff6a2b" strokeWidth={2} className="animate-pulse" />}
            <rect x={b.x} y={b.y} width={b.w} height={b.h} rx={8} fill="#151920" stroke={on ? '#ff6a2b' : '#2a3039'} />
            <rect x={b.x} y={b.y} width={b.w} height={20} rx={8} fill={TYPE_COLOR[b.c.type] ?? '#3a414c'} />
            <rect x={b.x} y={b.y + 12} width={b.w} height={8} fill={TYPE_COLOR[b.c.type] ?? '#3a414c'} />
            <text x={b.x + 8} y={b.y + 14} fontSize="11" fontWeight="600" fill="#e7e9ec">{b.c.ref}</text>
            <text x={b.x + b.w - 6} y={b.y + 14} fontSize="8.5" fill="#e7e9ecaa" textAnchor="end">{b.c.type}</text>
            <text x={b.x + b.w / 2} y={b.y + b.h - 6} fontSize="8.5" fill="#8a919c" textAnchor="middle">{b.c.part.length > 28 ? b.c.part.slice(0, 27) + '…' : b.c.part}</text>
            {b.left.map((p, i) => (
              <g key={`l${p}`}>
                <line x1={b.x - 5} x2={b.x} y1={b.y + 30 + i * 14} y2={b.y + 30 + i * 14} stroke="#5b626d" />
                <text x={b.x + 5} y={b.y + 33 + i * 14} fontSize="9" fill="#b8bec7" className="num">{p}</text>
              </g>
            ))}
            {b.right.map((p, i) => (
              <g key={`r${p}`}>
                <line x1={b.x + b.w} x2={b.x + b.w + 5} y1={b.y + 30 + i * 14} y2={b.y + 30 + i * 14} stroke="#5b626d" />
                <text x={b.x + b.w - 5} y={b.y + 33 + i * 14} fontSize="9" fill="#b8bec7" textAnchor="end" className="num">{p}</text>
              </g>
            ))}
          </g>
        );
      })}
    </svg>
  );
}

function NetlistEditor({ value, onApply }: { value: Schematic; onApply: (s: Schematic) => void }) {
  const [text, setText] = useState(() => JSON.stringify(value, null, 1));
  const [err, setErr] = useState<string | null>(null);
  const apply = () => {
    try {
      const parsed = Schematic.safeParse(JSON.parse(text));
      if (!parsed.success) throw new Error(parsed.error.issues.slice(0, 4).map((i) => `${i.path.join('.')}: ${i.message}`).join('; '));
      onApply(parsed.data);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  };
  return (
    <div className="flex h-full flex-col gap-2 p-3">
      <div className="text-[11px] text-mute">Netlist JSON — components with <code>ratings</code> (V, A, Ah, Ω, F, N·m) and <code>pins</code>; nets list <code>REF.PIN</code> nodes. Validated with zod before checking.</div>
      <textarea value={text} onChange={(e) => setText(e.target.value)} spellCheck={false} className="input min-h-0 flex-1 resize-none font-mono text-[11px] leading-snug" />
      {err && <ErrorBox error={err} />}
      <div className="flex gap-2"><button className="btn btn-accent" onClick={apply}>Validate & check</button></div>
    </div>
  );
}
