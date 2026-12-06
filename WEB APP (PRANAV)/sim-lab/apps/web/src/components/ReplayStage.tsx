import { useMemo, useState, type ReactNode } from 'react';
import type * as THREE from 'three';
import type { SimResult } from '@lab/sim';
import { Studio } from '../three/Studio';
import { MechanismView, localTime, payloadPosition } from '../three/MechanismView';
import { duration, fireTime } from '../three/trace';
import { useLab } from '../lib/store';
import { Scrubber } from './Scrubber';
import { download, recordCanvas } from '../lib/download';
import { Toggle, Spinner } from './ui';

export interface Lane {
  id: string;
  label: string;
  result: SimResult;
  color?: string;
}

/**
 * One or more simulated runs on a shared stage. With several lanes the runs are
 * offset sideways and aligned at the moment they fire so they can be compared frame by frame.
 */
export function ReplayStage({ lanes, loading, target, children, autoCamera = true, height = 'h-full', showToggles = true, highlight }: { lanes: Lane[]; loading?: boolean; target?: { x: number; z: number; radius: number } | null; children?: ReactNode; autoCamera?: boolean; height?: string; showToggles?: boolean; highlight?: string | null }) {
  const overlays = useLab((s) => s.overlays);
  const [canvas, setCanvas] = useState<HTMLCanvasElement | null>(null);
  const setOverlay = useLab((s) => s.setOverlay);
  const multi = lanes.length > 1;
  const spacing = 0.75;
  const offsets = lanes.map((_, i) => (i - (lanes.length - 1) / 2) * spacing);
  const dur = useMemo(() => {
    if (!lanes.length) return 1;
    if (!multi) return duration(lanes[0]!.result);
    return Math.max(...lanes.map((l) => duration(l.result) - fireTime(l.result) + 0.25));
  }, [lanes, multi]);
  const events = multi ? [] : lanes[0]?.result.events ?? [];
  const follow = useMemo(() => {
    if (!lanes.length) return undefined;
    return (t: number, out: THREE.Vector3) => {
      let n = 0, x = 0, y = 0;
      for (const l of lanes) {
        const lt = localTime(l.result, t, multi);
        if (lt < fireTime(l.result)) continue;
        payloadPosition(l.result, lt, out);
        if (!Number.isFinite(out.x)) continue;
        x += out.x; y += out.y; n++;
      }
      if (!n) return false;
      out.set(x / n, Math.max(0.2, y / n), 0);
      return true;
    };
  }, [lanes, multi]);

  return (
    <div className={`relative ${height} overflow-hidden rounded-2xl border border-line bg-graphite`}>
      <Studio onCanvas={setCanvas} target={target ?? null} autoCamera={autoCamera} follow={follow} initial={multi ? [1.4, 1.3, 3.2] : [1.2, 0.8, 1.9]} lookAt={[0.35, 0.22, 0]}>
        {lanes.map((l, i) => (
          <MechanismView key={l.id + i} result={l.result} lane={offsets[i]} align={multi} tint={multi && i > 0 && overlays.ghost ? l.color : undefined} highlight={highlight} />
        ))}
      </Studio>
      {multi && (
        <div className="pointer-events-none absolute left-3 top-3 flex flex-col gap-1">
          {lanes.map((l) => (
            <span key={l.id} className="inline-flex items-center gap-1.5 rounded-md bg-panel/80 px-2 py-0.5 text-[11px] backdrop-blur">
              <span className="h-2 w-2 rounded-full" style={{ background: l.color }} />
              {l.label}
            </span>
          ))}
          <span className="text-[10px] text-dim">aligned at release · lanes offset sideways</span>
        </div>
      )}
      <div className="absolute right-3 top-3 flex flex-wrap items-center justify-end gap-1">
        {lanes.length > 0 && <ExportButtons canvas={canvas} duration={dur} name={lanes.map((l) => l.label).join('-vs-')} />}
        {showToggles && (
          <div className="flex flex-wrap justify-end gap-1 rounded-lg bg-panel/70 p-1 backdrop-blur">
            <Toggle on={overlays.forces} onChange={(v) => setOverlay('forces', v)} label="forces" />
            <Toggle on={overlays.springs} onChange={(v) => setOverlay('springs', v)} label="springs" />
            <Toggle on={overlays.trails} onChange={(v) => setOverlay('trails', v)} label="trail" />
            <Toggle on={overlays.stress} onChange={(v) => setOverlay('stress', v)} label="stress" />
            <Toggle on={overlays.dof} onChange={(v) => setOverlay('dof', v)} label="depth of field" />
          </div>
        )}
      </div>
      {loading && (
        <div className="absolute inset-0 flex items-center justify-center bg-graphite/40 backdrop-blur-[2px]">
          <span className="flex items-center gap-2 rounded-lg bg-panel px-3 py-2 text-[12px] text-mute">
            <Spinner /> Simulating at 1 kHz…
          </span>
        </div>
      )}
      <div className="absolute inset-x-3 bottom-3">
        {children}
        {lanes.length > 0 && <Scrubber duration={dur} events={events} />}
      </div>
    </div>
  );
}

function ExportButtons({ canvas, duration, name }: { canvas: HTMLCanvasElement | null; duration: number; name: string }) {
  const [rec, setRec] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const file = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'replay';
  const shot = () => {
    if (!canvas) return;
    canvas.toBlob((b) => b && download(`${file}.png`, b), 'image/png');
  };
  const clip = async () => {
    if (!canvas || rec) return;
    setRec(true);
    setErr(null);
    const st = useLab.getState();
    const speed = st.playback.speed;
    st.setPlayback({ t: 0, playing: true });
    try {
      const blob = await recordCanvas(canvas, Math.min(20, duration / Math.max(0.05, speed) + 0.3));
      download(`${file}.webm`, blob);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
    useLab.getState().setPlayback({ playing: false });
    setRec(false);
  };
  return (
    <div className="flex items-center gap-1 rounded-lg bg-panel/70 p-1 backdrop-blur" title={err ?? undefined}>
      <button className="rounded-md px-1.5 py-0.5 text-[11px] text-mute hover:bg-panel2 hover:text-ink" onClick={shot} disabled={!canvas}>Screenshot</button>
      <button className={`rounded-md px-1.5 py-0.5 text-[11px] hover:bg-panel2 ${rec ? 'text-bad' : 'text-mute hover:text-ink'}`} onClick={() => void clip()} disabled={!canvas || rec}>
        {rec ? '● recording…' : 'Clip (WebM)'}
      </button>
      {err && <span className="text-[10px] text-bad">{err}</span>}
    </div>
  );
}
