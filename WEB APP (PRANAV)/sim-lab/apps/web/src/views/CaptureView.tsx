import { useEffect, useRef, useState } from 'react';
import { useDemo } from '../lib/demo';
import { motion } from 'framer-motion';
import { Studio } from '../three/Studio';
import { MechanismView } from '../three/MechanismView';
import { useLab, type CaptureImage } from '../lib/store';
import { useResult } from '../lib/hooks';
import { aiCall, fileToImage } from '../lib/ai';
import { renderSyntheticFootage, trackFootage, SYNTH_META, type FootageMeta } from '../lib/footage';
import { Panel, Spinner, ErrorBox, SourceBadge } from '../components/ui';
import type { TwinInference } from '@lab/schema';

const uid = () => Math.random().toString(36).slice(2, 9);

/** Rendered stand-in for a phone photo of the as-built V1 (the example project ships no real photos). */
function PhotoBooth({ onShot }: { onShot: (url: string) => void }) {
  const { result } = useResult('v1');
  const canvas = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    if (!result) return;
    const id = setTimeout(() => canvas.current && onShot(canvas.current.toDataURL('image/jpeg', 0.9)), 1800);
    return () => clearTimeout(id);
  }, [result, onShot]);
  if (!result) return null;
  return (
    <div className="pointer-events-none fixed -left-[2000px] top-0 h-[800px] w-[1200px]">
      <Studio initial={[0.55, 0.42, 0.78]} lookAt={[0.0, 0.14, 0]} distanceMarks={false} onCanvas={(c) => (canvas.current = c)}>
        <MechanismView result={result} timeOverride={() => 0} showOverlays={false} stressGlow={false} />
        {/* US quarter for scale: 24.26 mm × 1.75 mm */}
        <mesh position={[0.21, 0.000875, 0.16]} castShadow>
          <cylinderGeometry args={[0.01213, 0.01213, 0.00175, 48]} />
          <meshStandardMaterial color="#c8ccd2" metalness={0.9} roughness={0.28} />
        </mesh>
      </Studio>
    </div>
  );
}

function SketchPad({ onAdd }: { onAdd: (url: string) => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const [dirty, setDirty] = useState(false);
  useEffect(() => {
    const c = ref.current!;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#f4f1ea';
    ctx.fillRect(0, 0, c.width, c.height);
  }, []);
  const pos = (e: React.PointerEvent) => {
    const r = ref.current!.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * ref.current!.width, ((e.clientY - r.top) / r.height) * ref.current!.height] as const;
  };
  const clear = () => {
    const ctx = ref.current!.getContext('2d')!;
    ctx.fillStyle = '#f4f1ea';
    ctx.fillRect(0, 0, ref.current!.width, ref.current!.height);
    setDirty(false);
  };
  return (
    <div>
      <canvas
        ref={ref}
        width={640}
        height={360}
        className="w-full cursor-crosshair touch-none rounded-lg border border-line"
        onPointerDown={(e) => {
          drawing.current = true;
          const ctx = ref.current!.getContext('2d')!;
          const [x, y] = pos(e);
          ctx.beginPath();
          ctx.moveTo(x, y);
          (e.target as HTMLElement).setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (!drawing.current) return;
          const ctx = ref.current!.getContext('2d')!;
          const [x, y] = pos(e);
          ctx.lineTo(x, y);
          ctx.strokeStyle = '#1b1d22';
          ctx.lineWidth = 3;
          ctx.lineCap = 'round';
          ctx.stroke();
          setDirty(true);
        }}
        onPointerUp={() => (drawing.current = false)}
      />
      <div className="mt-2 flex gap-2">
        <button className="btn" disabled={!dirty} onClick={() => { onAdd(ref.current!.toDataURL('image/png')); clear(); }}>Add sketch</button>
        <button className="btn btn-ghost" onClick={clear}>Clear</button>
      </div>
    </div>
  );
}

type SpeechRec = { lang: string; interimResults: boolean; continuous: boolean; start: () => void; stop: () => void; onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void; onend: () => void; onerror: (e: { error: string }) => void };

function useSpeech(onFinal: (text: string) => void) {
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState('');
  const [error, setError] = useState<string | null>(null);
  const rec = useRef<SpeechRec | null>(null);
  const Ctor = (window as unknown as { SpeechRecognition?: new () => SpeechRec; webkitSpeechRecognition?: new () => SpeechRec }).SpeechRecognition ?? (window as unknown as { webkitSpeechRecognition?: new () => SpeechRec }).webkitSpeechRecognition;
  const start = () => {
    if (!Ctor) return setError('Speech recognition is not available in this browser — type instead.');
    const r = new Ctor();
    r.lang = 'en-US';
    r.interimResults = true;
    r.continuous = true;
    r.onresult = (e) => {
      let fin = '', mid = '';
      for (let i = 0; i < e.results.length; i++) {
        const res = e.results[i]!;
        if (res.isFinal) fin += res[0]!.transcript; else mid += res[0]!.transcript;
      }
      setInterim(mid);
      if (fin) onFinal(fin.trim());
    };
    r.onend = () => setListening(false);
    r.onerror = (e) => { setError(`Microphone: ${e.error}`); setListening(false); };
    rec.current = r;
    setError(null);
    r.start();
    setListening(true);
  };
  return { supported: !!Ctor, listening, interim, error, start, stop: () => rec.current?.stop() };
}

export function MicButton({ onText, label = 'Speak' }: { onText: (t: string) => void; label?: string }) {
  const sp = useSpeech(onText);
  return (
    <span className="inline-flex items-center gap-2">
      <button className={`btn ${sp.listening ? 'border-bad/60 text-bad' : ''}`} onClick={() => (sp.listening ? sp.stop() : sp.start())} title={sp.supported ? 'Web Speech API' : 'Not supported in this browser'}>
        {sp.listening ? <motion.span animate={{ opacity: [1, 0.3, 1] }} transition={{ repeat: Infinity, duration: 1 }}>● listening</motion.span> : `🎙 ${label}`}
      </button>
      {sp.interim && <span className="truncate text-[11px] italic text-mute">{sp.interim}</span>}
      {sp.error && <span className="text-[11px] text-warn">{sp.error}</span>}
    </span>
  );
}

function FootagePanel() {
  const tests = useLab((s) => s.realTests);
  const designs = useLab((s) => s.designs);
  const setRealTest = useLab((s) => s.setRealTest);
  const addRealTest = useLab((s) => s.addRealTest);
  const [busy, setBusy] = useState<{ id: string; f: number; msg: string } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [upload, setUpload] = useState<{ file: File; designId: string; meta: FootageMeta } | null>(null);
  useDemo({
    'capture:footage': async () => {
      const t = useLab.getState().realTests.find((x) => x.groundTruth);
      if (!t) return;
      if (!t.videoUrl) await synth(t.id);
      if (!useLab.getState().realTests.find((x) => x.id === t.id)?.tracked) await track(t.id);
    },
  });

  const synth = async (id: string) => {
    const t = useLab.getState().realTests.find((x) => x.id === id)!;
    const d = useLab.getState().designs.find((x) => x.id === t.designId)!;
    setErr(null);
    try {
      const out = await renderSyntheticFootage(d, t.groundTruth?.multipliers ?? {}, (f, msg) => setBusy({ id, f, msg }), useLab.getState().meshes);
      setRealTest(id, { videoUrl: out.url, meta: out.meta, startT: out.startT, synthetic: true, status: `${out.frames} frames rendered` });
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  };
  const track = async (id: string) => {
    const t = useLab.getState().realTests.find((x) => x.id === id)!;
    if (!t.videoUrl) return;
    setErr(null);
    try {
      const tr = await trackFootage(t.videoUrl, t.meta ?? SYNTH_META, (f, msg) => setBusy({ id, f, msg }));
      setRealTest(id, { tracked: tr, status: `${tr.frames} frames tracked` });
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  };

  return (
    <Panel title="Test footage" right={<span className="text-[11px] text-mute">high-speed side view</span>} className="min-h-0">
      <div className="flex flex-col gap-3">
        {tests.map((t) => {
          const d = designs.find((x) => x.id === t.designId);
          return (
            <div key={t.id} className="rounded-xl border border-line bg-panel2/40 p-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="text-[13px] font-medium">{t.id} · {d?.label} {d?.name}</div>
                  <div className="text-[11px] text-mute">{t.note}</div>
                </div>
                {t.tracked ? <SourceBadge source="measured" /> : null}
              </div>
              {t.videoUrl ? (
                <video src={t.videoUrl} className="mt-2 w-full rounded-lg border border-line bg-black" controls muted loop autoPlay playsInline />
              ) : (
                <div className="mt-2 flex aspect-video items-center justify-center rounded-lg border border-dashed border-line text-[12px] text-mute">
                  {t.groundTruth ? 'Footage not rendered yet' : 'No video'}
                </div>
              )}
              {t.synthetic && t.groundTruth && (
                <div className="mt-2 rounded-lg bg-graphite/60 px-2.5 py-1.5 text-[11px] text-mute">
                  <b className="text-ink">Synthetic footage.</b> Rendered from the twin with hidden “real-world” physics the app has to discover: {t.groundTruth.explanation.replace(/^Synthetic footage: rendered from the twin with /, '')}
                </div>
              )}
              {busy?.id === t.id && (
                <div className="mt-2">
                  <div className="h-1.5 overflow-hidden rounded-full bg-line"><div className="h-full bg-accent transition-all" style={{ width: `${busy.f * 100}%` }} /></div>
                  <div className="mt-1 text-[11px] text-mute">{busy.msg}</div>
                </div>
              )}
              <div className="mt-2 flex flex-wrap gap-2">
                {t.groundTruth && <button className="btn" disabled={!!busy} onClick={() => synth(t.id)}>{t.videoUrl ? 'Re-render' : 'Render synthetic footage'}</button>}
                <button className="btn btn-accent" disabled={!t.videoUrl || !!busy} onClick={() => track(t.id)}>{t.tracked ? 'Re-track' : 'Track markers'}</button>
                {t.tracked && <button className="btn" onClick={() => useLab.getState().setTab('understand')}>Compare with twin →</button>}
              </div>
              {t.tracked && (
                <div className="mt-2 text-[11px] text-mute">
                  {t.tracked.frames} frames · {t.tracked.pxPerM.toFixed(0)} px/m from the floor marks · release at {(t.tracked.releaseT * 1000).toFixed(0)} ms (video time)
                  {t.tracked.warnings.map((w) => <div key={w} className="text-warn">⚠ {w}</div>)}
                </div>
              )}
            </div>
          );
        })}
        {err && <ErrorBox error={err} />}
        <div className="rounded-xl border border-dashed border-line p-3">
          <div className="text-[12.5px] font-medium">Your own test video</div>
          <div className="mt-1 text-[11px] text-mute">
            Film from the side. Marker convention:
            <span className="ml-1 inline-flex flex-wrap gap-2">
              {[['#ffe414', 'arm tip'], ['#14dcff', 'pivot'], ['#16f26a', 'chassis'], ['#ff1fd2', '2 floor marks'], ['#e8451c', 'payload']].map(([c, l]) => (
                <span key={l} className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full" style={{ background: c }} />{l}</span>
              ))}
            </span>
          </div>
          <input
            type="file"
            accept="video/*"
            className="mt-2 block text-[11px]"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) setUpload({ file: f, designId: useLab.getState().selectedId, meta: { ...SYNTH_META } });
            }}
          />
          {upload && (
            <div className="mt-2 grid grid-cols-2 gap-2 text-[11px]">
              <label className="flex flex-col gap-1">Design filmed
                <select className="input" value={upload.designId} onChange={(e) => setUpload({ ...upload, designId: e.target.value })}>
                  {designs.map((d) => <option key={d.id} value={d.id}>{d.label} {d.name}</option>)}
                </select>
              </label>
              <label className="flex flex-col gap-1">Capture fps
                <input className="input" type="number" value={upload.meta.captureFps} onChange={(e) => setUpload({ ...upload, meta: { ...upload.meta, captureFps: +e.target.value || 30 } })} />
              </label>
              <label className="flex flex-col gap-1">Playback fps
                <input className="input" type="number" value={upload.meta.playbackFps} onChange={(e) => setUpload({ ...upload, meta: { ...upload.meta, playbackFps: +e.target.value || 30 } })} />
              </label>
              <label className="flex flex-col gap-1">Floor marks apart (mm)
                <input className="input" type="number" value={upload.meta.rulerM * 1000} onChange={(e) => setUpload({ ...upload, meta: { ...upload.meta, rulerM: (+e.target.value || 500) / 1000 } })} />
              </label>
              <button
                className="btn btn-accent col-span-2"
                onClick={() => {
                  const id = `rt-${uid()}`;
                  addRealTest({ id, designId: upload.designId, videoUrl: URL.createObjectURL(upload.file), fps: upload.meta.captureFps, note: upload.file.name, meta: upload.meta });
                  setUpload(null);
                }}
              >
                Add test
              </button>
            </div>
          )}
        </div>
      </div>
    </Panel>
  );
}

export function CaptureView() {
  const images = useLab((s) => s.capture.images);
  const notes = useLab((s) => s.capture.notes);
  const addImage = useLab((s) => s.addImage);
  const removeImage = useLab((s) => s.removeImage);
  const setNotes = useLab((s) => s.setNotes);
  const setTwin = useLab((s) => s.setTwin);
  const [booth, setBooth] = useState(false);
  const [building, setBuilding] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [drag, setDrag] = useState(false);
  useDemo({ 'capture:photo': () => setBooth(true), 'capture:build': () => build() });

  const addFiles = async (files: FileList | File[]) => {
    for (const f of Array.from(files)) {
      if (!f.type.startsWith('image/')) continue;
      const img = await fileToImage(f);
      addImage({ id: uid(), name: f.name, kind: 'photo', ...img });
    }
  };
  const build = async () => {
    setBuilding(true);
    setErr(null);
    const photos = images.filter((i) => i.kind === 'photo');
    const sketches = images.filter((i) => i.kind === 'sketch');
    const onlyExample = images.length > 0 && images.every((i) => i.example) && !notes.trim();
    const env = await aiCall<TwinInference>(
      'twin',
      { images: photos.map(({ data, mediaType }) => ({ data, mediaType })), sketches: sketches.map(({ data, mediaType }) => ({ data, mediaType })), notes },
      'twin',
      undefined,
      onlyExample ? 'example-photo' : `user:${images.map((i) => i.id).join(',')}`,
    );
    setBuilding(false);
    if (!env.ok) return setErr(env.error ?? 'Twin inference failed.');
    setTwin(env);
    useLab.getState().setTab('understand');
  };

  return (
    <div className="grid min-h-0 flex-1 grid-cols-[1.25fr_1fr] gap-3">
      <div className="flex min-h-0 flex-col gap-3 overflow-y-auto pr-1 [&>*]:shrink-0">
        <Panel title="Photos" right={<span className="text-[11px] text-mute">include a coin or ruler for scale</span>}>
          <div
            className={`flex min-h-[140px] flex-wrap gap-2 rounded-xl border border-dashed p-2 transition ${drag ? 'border-accent bg-accent/5' : 'border-line'}`}
            onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
            onDragLeave={() => setDrag(false)}
            onDrop={(e) => { e.preventDefault(); setDrag(false); void addFiles(e.dataTransfer.files); }}
          >
            {images.length === 0 && (
              <div className="flex w-full flex-col items-center justify-center gap-2 py-6 text-[12px] text-mute">
                Drop photos of the robot here
                <div className="flex gap-2">
                  <label className="btn cursor-pointer">Choose files<input type="file" accept="image/*" multiple className="hidden" onChange={(e) => e.target.files && void addFiles(e.target.files)} /></label>
                  <button className="btn" disabled={booth} onClick={() => setBooth(true)}>{booth ? <Spinner /> : null} Use example photo</button>
                </div>
              </div>
            )}
            {images.map((i: CaptureImage) => (
              <motion.div key={i.id} layout initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} className="group relative h-[130px] overflow-hidden rounded-lg border border-line">
                <img src={i.url} alt={i.name} className="h-full w-auto" />
                <span className="absolute left-1.5 top-1.5 rounded bg-graphite/80 px-1.5 text-[10px] text-mute">{i.kind}{i.example ? ' · rendered stand-in' : ''}</span>
                <button className="absolute right-1.5 top-1.5 hidden rounded bg-graphite/80 px-1.5 text-[11px] group-hover:block" onClick={() => removeImage(i.id)}>✕</button>
              </motion.div>
            ))}
            {images.length > 0 && (
              <label className="flex h-[130px] w-[110px] cursor-pointer items-center justify-center rounded-lg border border-dashed border-line text-[22px] text-dim hover:text-ink">
                +<input type="file" accept="image/*" multiple className="hidden" onChange={(e) => e.target.files && void addFiles(e.target.files)} />
              </label>
            )}
          </div>
          {booth && (
            <PhotoBooth
              onShot={(url) => {
                addImage({ id: 'example-v1', name: 'v1-workbench.jpg', url, data: url.split(',')[1]!, mediaType: 'image/jpeg', kind: 'photo', example: true });
                setBooth(false);
              }}
            />
          )}
          <p className="mt-2 text-[11px] text-dim">The example project has no real photographs, so “example photo” renders the as-built V1 twin with a US quarter for scale and treats it like a phone photo.</p>
        </Panel>
        <Panel title="Sketch" right={<span className="text-[11px] text-mute">napkin sketches help the twin too</span>}>
          <SketchPad onAdd={(url) => addImage({ id: uid(), name: 'sketch.png', url, data: url.split(',')[1]!, mediaType: 'image/png', kind: 'sketch' })} />
        </Panel>
        <Panel title="Notes & voice">
          <textarea className="input h-24 w-full resize-none" placeholder="e.g. four #64 bands, MG90S servo pin latch, arm is 320 mm PLA…" value={notes} onChange={(e) => setNotes(e.target.value)} />
          <div className="mt-2 flex items-center justify-between gap-2">
            <MicButton onText={(t) => setNotes((useLab.getState().capture.notes + ' ' + t).trim())} label="Dictate" />
            <button className="btn btn-accent" disabled={!images.length || building} onClick={build}>
              {building ? <><Spinner /> Building twin…</> : 'Build digital twin →'}
            </button>
          </div>
          {err && <div className="mt-2"><ErrorBox error={err} onRetry={build} /></div>}
          {!images.length && <div className="mt-1 text-right text-[11px] text-dim">add at least one photo</div>}
        </Panel>
      </div>
      <div className="flex min-h-0 flex-col overflow-y-auto">
        <FootagePanel />
      </div>
    </div>
  );
}
