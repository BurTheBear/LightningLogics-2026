import { useEffect, useRef } from 'react';
import type { SimEvent } from '@lab/schema';
import { useLab } from '../lib/store';

const EVENT_COLORS: Partial<Record<SimEvent['kind'], string>> = {
  'latch-release': '#ff6a2b', 'cord-cut': '#ff6a2b', 'cam-drop': '#ff6a2b', 'piston-fire': '#ff6a2b',
  'arm-stop': '#f2c14e', 'payload-release': '#b69cff', 'payload-land': '#43d08a', 'chassis-lift': '#ff4d5e', tip: '#ff4d5e',
  stall: '#ff4d5e', 'latch-jam': '#ff4d5e', 'latch-slip': '#ff4d5e', 'part-overload': '#ff4d5e', 'latch-engage': '#6cb6ff',
};

/** Playback bar with event markers. Space toggles play, ←/→ step 5 ms. */
export function Scrubber({ duration, events = [], offset = 0 }: { duration: number; events?: SimEvent[]; offset?: number }) {
  const t = useLab((s) => s.playback.t);
  const playing = useLab((s) => s.playback.playing);
  const speed = useLab((s) => s.playback.speed);
  const setPlayback = useLab((s) => s.setPlayback);
  const bar = useRef<HTMLDivElement>(null);

  useEffect(() => {
    (window as unknown as { __labDuration?: number }).__labDuration = duration;
  }, [duration]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable) return;
      const s = useLab.getState().playback;
      if (e.code === 'Space') {
        e.preventDefault();
        setPlayback({ playing: !s.playing, t: s.t >= duration - 1e-3 ? 0 : s.t });
      } else if (e.code === 'ArrowRight') setPlayback({ t: Math.min(duration, s.t + (e.shiftKey ? 0.05 : 0.005)), playing: false });
      else if (e.code === 'ArrowLeft') setPlayback({ t: Math.max(0, s.t - (e.shiftKey ? 0.05 : 0.005)), playing: false });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [duration, setPlayback]);

  const seek = (e: React.PointerEvent) => {
    if (!(e.buttons & 1) || !bar.current) return;
    const r = bar.current.getBoundingClientRect();
    setPlayback({ t: Math.max(0, Math.min(duration, ((e.clientX - r.left) / r.width) * duration)), playing: false });
  };
  const frac = duration > 0 ? t / duration : 0;
  return (
    <div className="flex items-center gap-3 rounded-xl border border-line bg-panel/90 px-3 py-2 backdrop-blur">
      <button className="btn h-8 w-8 justify-center p-0" onClick={() => setPlayback({ playing: !playing, t: t >= duration - 1e-3 ? 0 : t })} title="Play / pause (space)">
        {playing ? '❚❚' : '▶'}
      </button>
      <div className="flex gap-0.5">
        {[0.1, 0.25, 1].map((s) => (
          <button key={s} onClick={() => setPlayback({ speed: s })} className={`num rounded px-1.5 py-0.5 text-[10.5px] ${speed === s ? 'bg-accent/15 text-accent' : 'text-mute hover:text-ink'}`}>
            {s === 1 ? '1×' : `${s}×`}
          </button>
        ))}
      </div>
      <div ref={bar} className="relative h-8 flex-1 cursor-ew-resize" onPointerDown={seek} onPointerMove={seek}>
        <div className="absolute inset-x-0 top-1/2 h-1 -translate-y-1/2 rounded-full bg-line" />
        <div className="absolute left-0 top-1/2 h-1 -translate-y-1/2 rounded-full bg-accent" style={{ width: `${frac * 100}%` }} />
        {events.map((e, i) => {
          const x = (e.t - offset) / duration;
          if (x < 0 || x > 1) return null;
          return (
            <button
              key={i}
              className="group absolute top-1/2 -translate-x-1/2 -translate-y-1/2"
              style={{ left: `${x * 100}%` }}
              onPointerDown={(ev) => { ev.stopPropagation(); setPlayback({ t: e.t - offset, playing: false }); }}
            >
              <span className="block h-3 w-[3px] rounded-full" style={{ background: EVENT_COLORS[e.kind] ?? '#8a919c' }} />
              <span className="pointer-events-none absolute bottom-4 left-1/2 hidden -translate-x-1/2 whitespace-nowrap rounded bg-panel2 px-1.5 py-0.5 text-[10px] text-ink shadow group-hover:block">
                {e.label} · {(e.t * 1000).toFixed(0)} ms
              </span>
            </button>
          );
        })}
        <div className="absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-accent bg-graphite" style={{ left: `${frac * 100}%` }} />
      </div>
      <span className="num w-20 text-right text-[11px] text-mute">{(t * 1000).toFixed(0)} ms</span>
    </div>
  );
}
