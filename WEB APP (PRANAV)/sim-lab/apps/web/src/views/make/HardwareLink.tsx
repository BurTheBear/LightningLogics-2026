import { useEffect, useMemo, useRef, useState } from 'react';
import type { DesignFile } from '@lab/schema';
import { parseDeviceLine, type CompiledProgram, type SimResult, type DeviceLine } from '@lab/sim';
import { useLab } from '../../lib/store';
import { useDemo } from '../../lib/demo';
import { hasWebSerial, openSerial, openVirtual, fireStateName, type DeviceLink } from '../../lib/link';
import { fireTime, duration } from '../../three/trace';
import { ReplayStage } from '../../components/ReplayStage';
import { Panel, LineChart, Spinner } from '../../components/ui';

type Tel = Extract<DeviceLine, { kind: 'telemetry' }>;
interface LogLine { at: number; text: string; dir: 'in' | 'out' | 'sys' }

export function HardwareLink({ design, prog, result }: { design: DesignFile; prog: CompiledProgram; result: SimResult | null }) {
  const [link, setLink] = useState<DeviceLink | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [log, setLog] = useState<LogLine[]>([]);
  const [tel, setTel] = useState<Tel | null>(null);
  const [history, setHistory] = useState<{ t: number[]; tilt: number[] }>({ t: [], tilt: [] });
  const [showTel, setShowTel] = useState(false);
  const [cmd, setCmd] = useState('');
  const [servo, setServo] = useState(prog.config.servoHoldDeg);
  const [cocked, setCocked] = useState(true);
  const [ghostOn, setGhostOn] = useState<'waiting' | 'flying' | 'done'>('waiting');
  const buf = useRef<LogLine[]>([]);
  const latest = useRef<Tel | null>(null);
  const hist = useRef<{ t: number[]; tilt: number[] }>({ t: [], tilt: [] });
  const fireWall = useRef<number | null>(null);
  const linkRef = useRef<DeviceLink | null>(null);
  const showTelRef = useRef(showTel);
  showTelRef.current = showTel;
  const fireName = fireStateName(prog);
  const fireSimT = result ? fireTime(result) : 0;

  const onLine = (raw: string) => {
    const p = parseDeviceLine(raw);
    if (!p) return;
    if (p.kind === 'telemetry') {
      latest.current = p;
      const h = hist.current;
      h.t.push(p.ms / 1000);
      h.tilt.push(p.tilt);
      if (h.t.length > 400) {
        h.t.splice(0, h.t.length - 400);
        h.tilt.splice(0, h.tilt.length - 400);
      }
      if (!showTelRef.current) return;
    }
    if (p.kind === 'event' && p.state === fireName) fireWall.current = performance.now();
    if (p.kind === 'event' && p.state !== fireName && fireWall.current !== null && performance.now() - fireWall.current > 200) fireWall.current = null;
    buf.current.push({ at: performance.now(), text: raw.trim(), dir: 'in' });
  };

  // flush the line buffer / telemetry to React at ~12 Hz, drive the ghost every frame
  useEffect(() => {
    const iv = window.setInterval(() => {
      if (buf.current.length) {
        const add = buf.current.splice(0);
        setLog((l) => [...l, ...add].slice(-250));
      }
      setTel(latest.current);
      setHistory({ t: [...hist.current.t], tilt: [...hist.current.tilt] });
    }, 80);
    let raf = 0;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      if (!result) return;
      const st = useLab.getState();
      if (fireWall.current !== null) {
        const t = Math.min(duration(result), fireSimT + (performance.now() - fireWall.current) / 1000);
        st.setPlayback({ t, playing: false });
        setGhostOn(t >= duration(result) - 1e-3 ? 'done' : 'flying');
      }
    };
    raf = requestAnimationFrame(loop);
    return () => {
      window.clearInterval(iv);
      cancelAnimationFrame(raf);
    };
  }, [result, fireSimT]);

  useEffect(() => () => void linkRef.current?.close(), []);
  // reconnecting with a new program (tuning changed / another design) needs a fresh virtual device
  useEffect(() => {
    if (linkRef.current?.kind === 'virtual') void disconnect('Program changed — reconnect the virtual device.');
  }, [prog]); // eslint-disable-line react-hooks/exhaustive-deps

  const sys = (text: string) => setLog((l) => [...l, { at: performance.now(), text, dir: 'sys' as const }].slice(-250));
  const reset = () => {
    hist.current = { t: [], tilt: [] };
    latest.current = null;
    fireWall.current = null;
    setGhostOn('waiting');
    useLab.getState().setPlayback({ t: 0, playing: false });
  };
  const connectVirtual = () => {
    reset();
    const l = openVirtual(prog, result, fireSimT, onLine);
    if (l.device) l.device.cocked = cocked;
    linkRef.current = l;
    setLink(l);
    setErr(null);
    sys(`Virtual ${design.label} connected — the generated firmware’s state table; its IMU reads the twin’s simulated tilt.`);
  };
  const connectSerial = async () => {
    setConnecting(true);
    setErr(null);
    try {
      reset();
      const l = await openSerial(onLine, (why) => {
        sys(`Port closed (${why}).`);
        linkRef.current = null;
        setLink(null);
      });
      linkRef.current = l;
      setLink(l);
      sys('USB serial open at 115 200 baud. Waiting for READY…');
      await l.send('PING');
    } catch (e) {
      const m = e instanceof Error ? e.message : String(e);
      if (!/No port selected|cancel/i.test(m)) setErr(m);
    }
    setConnecting(false);
  };
  async function disconnect(note?: string) {
    const l = linkRef.current;
    linkRef.current = null;
    setLink(null);
    await l?.close();
    if (note) sys(note);
  }
  const send = async (c: string) => {
    if (!linkRef.current) return;
    buf.current.push({ at: performance.now(), text: c, dir: 'out' });
    if (c === 'ARM') {
      fireWall.current = null;
      setGhostOn('waiting');
      useLab.getState().setPlayback({ t: 0, playing: false });
    }
    await linkRef.current.send(c);
  };

  useDemo({ 'link:connect': () => { if (!linkRef.current && result) connectVirtual(); }, 'link:arm': () => send('ARM') });
  const lanes = useMemo(() => (result ? [{ id: design.id, label: `${design.label} twin`, result }] : []), [result, design.id, design.label]);
  const t = tel;
  const virtual = link?.kind === 'virtual';

  return (
    <div className="flex min-h-0 flex-1 gap-3">
      <div className="flex w-[360px] shrink-0 flex-col gap-3 overflow-hidden">
        <Panel title="Connection" right={link ? <span className="flex items-center gap-1.5 text-[11px] text-good"><span className="h-1.5 w-1.5 animate-pulse rounded-full bg-good" />{virtual ? 'virtual device' : 'USB serial'}</span> : <span className="text-[11px] text-dim">not connected</span>}>
          <div className="flex flex-wrap gap-2">
            {link ? (
              <button className="btn py-1 text-[12px]" onClick={() => void disconnect('Disconnected.')}>Disconnect</button>
            ) : (
              <>
                <button className="btn btn-primary py-1 text-[12px]" onClick={connectVirtual} disabled={!result}>{result ? 'Virtual device (twin)' : <><Spinner size={11} /> simulating…</>}</button>
                <button className="btn py-1 text-[12px]" onClick={() => void connectSerial()} disabled={!hasWebSerial() || connecting} title={hasWebSerial() ? 'Pick the Arduino’s USB port' : 'Web Serial needs Chrome or Edge on desktop'}>
                  {connecting ? <Spinner size={11} /> : '⌁'} USB board
                </button>
              </>
            )}
          </div>
          {err && <p className="mt-2 text-[12px] text-bad">{err}</p>}
          <p className="mt-2 text-[11.5px] text-dim">Flash the sketch from Control code, then connect the board. The virtual device runs the identical state table and serial protocol, so this panel behaves the same with or without hardware.</p>
        </Panel>
        <Panel title="Commands">
          <div className="flex flex-wrap gap-1.5">
            <button className="btn py-1 text-[12px]" disabled={!link} onClick={() => void send('PING')}>PING</button>
            <button className="btn btn-primary py-1 text-[12px]" disabled={!link} onClick={() => void send('ARM')}>ARM ▶</button>
            <button className="btn py-1 text-[12px] text-bad" disabled={!link} onClick={() => void send('ABORT')}>ABORT</button>
            <button className="btn py-1 text-[12px]" disabled={!link} onClick={() => void send('RESET')}>RESET</button>
            <button className="btn py-1 text-[12px]" disabled={!link} onClick={() => void send('DRIVE 0.6 0.6 600')}>Drive ↑ 0.6 s</button>
          </div>
          <label className="mt-2 flex items-center gap-2 text-[12px]">
            <span className="w-16 text-mute">Servo</span>
            <input type="range" min={0} max={180} value={servo} onChange={(e) => setServo(Number(e.target.value))} onMouseUp={() => void send(`SERVO ${servo}`)} onKeyUp={() => void send(`SERVO ${servo}`)} disabled={!link} className="flex-1 accent-[#ff6a2b]" />
            <span className="num w-9 text-right">{servo}°</span>
          </label>
          {virtual && (
            <label className="mt-1.5 flex items-center gap-2 text-[12px]">
              <input type="checkbox" checked={cocked} onChange={(e) => { setCocked(e.target.checked); if (link?.device) link.device.cocked = e.target.checked; }} />
              <span className="text-mute">Arm cocked (virtual limit switch)</span>
            </label>
          )}
          <form className="mt-2 flex gap-1.5" onSubmit={(e) => { e.preventDefault(); if (cmd.trim()) void send(cmd.trim().toUpperCase()); setCmd(''); }}>
            <input className="num min-w-0 flex-1 rounded-lg border border-line bg-panel2 px-2 py-1 text-[12px]" placeholder="SERVO 90 · DRIVE 0.5 -0.5 400" value={cmd} onChange={(e) => setCmd(e.target.value)} disabled={!link} />
            <button className="btn py-1 text-[12px]" disabled={!link}>Send</button>
          </form>
        </Panel>
        <Panel className="flex min-h-0 flex-1 flex-col" title="Serial" right={<label className="flex items-center gap-1 text-[11px] text-mute"><input type="checkbox" checked={showTel} onChange={(e) => setShowTel(e.target.checked)} /> telemetry</label>}>
          <Console log={log} />
        </Panel>
      </div>

      <div className="flex w-[300px] shrink-0 flex-col gap-3 overflow-auto">
        <Panel title="Board" right={<span className="text-[11px] text-dim">{t ? `${(t.ms / 1000).toFixed(1)} s` : '—'}</span>}>
          <div className="flex flex-wrap gap-1">
            {prog.states.map((s) => (
              <span key={s.cName} className={`num rounded-md border px-1.5 py-0.5 text-[11px] transition ${t?.state === s.name ? (s.cName === 'ST_SAFE' ? 'border-bad bg-bad/20 text-bad' : 'border-accent bg-accent/20 text-ink') : 'border-line text-dim'}`}>{s.name}</span>
            ))}
          </div>
          <div className="mt-3 grid grid-cols-2 gap-3">
            <ServoDial deg={t?.servo ?? prog.config.servoHoldDeg} hold={prog.config.servoHoldDeg} release={prog.config.servoReleaseDeg} />
            <div className="space-y-2 text-[12px]">
              <Led on={!!t && t.state !== prog.states[0]!.name} label={`LED ${prog.pins.led ?? ''}`} />
              <Led on={!!t?.cocked} label="arm cocked" color="bg-measured" />
              <MotorBar label="A" duty={t?.dutyA ?? 0} />
              <MotorBar label="B" duty={t?.dutyB ?? 0} />
            </div>
          </div>
        </Panel>
        <Panel title="Tilt (IMU)" right={<span className={`num text-[12px] ${t && t.tilt > prog.config.tiltAbortDeg ? 'text-bad' : 'text-ink'}`}>{t ? `${t.tilt.toFixed(1)}°` : '—'}</span>}>
          <LineChart height={120} series={[{ name: 'tilt', x: history.t, y: history.tilt, color: '#6cb6ff' }]} yRange={[0, Math.max(prog.config.tiltAbortDeg + 5, ...history.tilt.slice(-200))]} yFormat={(v) => `${v.toFixed(0)}°`} markers={[]} band={history.t.length ? { x0: history.t[0]!, x1: history.t[history.t.length - 1]!, color: 'transparent' } : undefined} />
          <p className="mt-1 text-[11px] text-dim">Abort above {prog.config.tiltAbortDeg}°. {virtual ? 'Virtual IMU = the twin’s simulated chassis tilt after release.' : 'Measured by the MPU-6050 on the board.'}</p>
        </Panel>
      </div>

      <div className="relative min-h-0 flex-1">
        {result ? <ReplayStage lanes={lanes} showToggles={false} autoCamera /> : <div className="flex h-full items-center justify-center rounded-2xl border border-line"><Spinner /></div>}
        <div className="pointer-events-none absolute left-3 top-3 rounded-lg bg-black/55 px-2.5 py-1.5 text-[12px] backdrop-blur">
          <div className="font-medium">Ghost robot <span className="text-mute">— the twin’s prediction</span></div>
          <div className="text-[11px] text-mute">{ghostOn === 'waiting' ? `Starts when the board reports “${fireName ?? 'fire'}”.` : ghostOn === 'flying' ? 'Following the board’s release in real time.' : 'Prediction finished — film the real launch and bring it to Capture.'}</div>
        </div>
      </div>
    </div>
  );
}

function Console({ log }: { log: LogLine[] }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.scrollTo({ top: ref.current.scrollHeight });
  }, [log]);
  return (
    <div ref={ref} className="num min-h-[120px] flex-1 overflow-auto rounded-lg bg-[#0a0c0f] p-2 text-[11px] leading-[1.5]">
      {log.length === 0 && <span className="text-dim">No traffic yet.</span>}
      {log.map((l, i) => (
        <div key={i} className={l.dir === 'out' ? 'text-accent' : l.dir === 'sys' ? 'text-dim italic' : l.text.startsWith('ERR') ? 'text-bad' : l.text.startsWith('E,') ? 'text-good' : 'text-mute'}>
          {l.dir === 'out' ? '› ' : l.dir === 'sys' ? '· ' : '‹ '}
          {l.text}
        </div>
      ))}
    </div>
  );
}

function ServoDial({ deg, hold, release }: { deg: number; hold: number; release: number }) {
  const a = (d: number) => ((180 - d) * Math.PI) / 180;
  const pt = (d: number, r: number) => [50 + Math.cos(a(d)) * r, 52 - Math.sin(a(d)) * r] as const;
  const [x, y] = pt(deg, 36);
  const [hx, hy] = pt(hold, 42);
  const [rx, ry] = pt(release, 42);
  return (
    <div>
      <svg viewBox="0 0 100 62" className="w-full">
        <path d="M 10 52 A 40 40 0 0 1 90 52" fill="none" stroke="#252a32" strokeWidth={6} strokeLinecap="round" />
        <circle cx={hx} cy={hy} r={2.4} fill="#43d08a" />
        <circle cx={rx} cy={ry} r={2.4} fill="#ff6a2b" />
        <line x1={50} y1={52} x2={x} y2={y} stroke="#e7e9ec" strokeWidth={3} strokeLinecap="round" style={{ transition: 'all 120ms' }} />
        <circle cx={50} cy={52} r={4} fill="#e7e9ec" />
      </svg>
      <div className="flex justify-between text-[10px] text-dim"><span className="text-good">hold {hold}°</span><span className="num text-ink">{deg}°</span><span className="text-accent">rel {release}°</span></div>
    </div>
  );
}

function Led({ on, label, color = 'bg-good' }: { on: boolean; label: string; color?: string }) {
  return (
    <div className="flex items-center gap-2">
      <span className={`h-2.5 w-2.5 rounded-full transition ${on ? `${color} shadow-[0_0_10px_currentColor]` : 'bg-line'}`} />
      <span className="text-mute">{label}</span>
    </div>
  );
}

function MotorBar({ label, duty }: { label: string; duty: number }) {
  return (
    <div>
      <div className="flex justify-between text-[11px] text-mute"><span>motor {label}</span><span className="num">{duty.toFixed(2)}</span></div>
      <div className="relative h-1.5 rounded-full bg-line">
        <span className="absolute inset-y-0 left-1/2 w-px bg-mute/40" />
        <span className="absolute inset-y-0 rounded-full bg-accent transition-all" style={{ left: duty >= 0 ? '50%' : `${50 + duty * 50}%`, width: `${Math.abs(duty) * 50}%` }} />
      </div>
    </div>
  );
}
