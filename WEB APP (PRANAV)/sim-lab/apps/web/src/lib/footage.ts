import * as THREE from 'three';
import { applyMultipliers, buildMechanism, shapeMesh, type SimResult, type MeasuredTest } from '@lab/sim';
import type { DesignFile, MeshData, Part } from '@lab/schema';
import { simulateDesign } from './simPool';
import { bodyPoseAt, channelAt, fireTime } from '../three/trace';
import type { TrackedData } from './store';

/**
 * Test footage: a synthetic "real test" rendered from the twin with hidden ground-truth physics
 * (weaker bands, sticky latch, pivot friction), and a colour-marker tracker that measures any
 * footage that follows the marker convention below. The tracker only ever reads pixels.
 *
 * Marker convention (also for your own videos): yellow dot near the arm tip, cyan dot on the pivot,
 * green dot on the chassis, two magenta floor marks a known distance apart, orange/red payload.
 */
export interface FootageMeta {
  captureFps: number;
  playbackFps: number;
  /** distance between the two magenta floor marks, m */
  rulerM: number;
  /** world position (x, y) of the left magenta mark, m */
  rulerOrigin: [number, number];
}

export const SYNTH_META: FootageMeta = { captureFps: 120, playbackFps: 30, rulerM: 0.5, rulerOrigin: [0, 0] };
const W = 960, H = 540;
const VIEW = { x0: -0.72, y0: -0.1, s: W / 2.15 };
const px = (x: number, y: number): [number, number] => [(x - VIEW.x0) * VIEW.s, H - (y - VIEW.y0) * VIEW.s];

const ROLE_COLOR: Partial<Record<Part['role'], string>> = {
  chassis: '#6d7178', wheel: '#202326', tower: '#8d939c', arm: '#d4d6d9', tray: '#c9ccd0', hook: '#9aa0a8', stop: '#4a4f57', electronics: '#3c4540', bracket: '#9aa0a8', custom: '#b8bcc2', flywheel: '#7a7f87', cam: '#8d939c', counterweight: '#55595f', piston: '#a4a9b0',
};

function hull(pts: [number, number][]): [number, number][] {
  const p = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (p.length < 3) return p;
  const cross = (o: [number, number], a: [number, number], b: [number, number]) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo: [number, number][] = [], up: [number, number][] = [];
  for (const q of p) { while (lo.length >= 2 && cross(lo[lo.length - 2]!, lo[lo.length - 1]!, q) <= 0) lo.pop(); lo.push(q); }
  for (const q of p.reverse()) { while (up.length >= 2 && cross(up[up.length - 2]!, up[up.length - 1]!, q) <= 0) up.pop(); up.push(q); }
  return lo.slice(0, -1).concat(up.slice(0, -1));
}

/** Per-part silhouettes in body coordinates (convex hull of the part projected on the side plane). */
function silhouettes(result: SimResult, meshes: Record<string, MeshData>) {
  return result.bodies.map((b) =>
    b.parts
      .filter((p) => p.role !== 'payload')
      .map((p) => {
        const m = shapeMesh(p.shape, meshes);
        const q = new THREE.Quaternion(...p.rotation);
        const o = new THREE.Vector3(...p.offset);
        const v = new THREE.Vector3();
        const pts: [number, number][] = [];
        for (let i = 0; i < m.positions.length; i += 3) {
          v.set(m.positions[i]!, m.positions[i + 1]!, m.positions[i + 2]!).applyQuaternion(q).add(o);
          pts.push([v.x, v.y]);
        }
        return { role: p.role, z: Math.abs(p.offset[2]), poly: hull(pts) };
      })
      .sort((a, c) => c.z - a.z),
  );
}

export interface SynthOutput {
  url: string;
  blob: Blob;
  meta: FootageMeta;
  frames: number;
  /** physical (sim) time of video frame 0 */
  startT: number;
  truth: SimResult;
}

/** Render the synthetic test video in real time (MediaRecorder) — about 6 s for 1.5 s of 120 fps slow motion. */
export async function renderSyntheticFootage(design: DesignFile, multipliers: Record<string, number>, onProgress?: (f: number, msg: string) => void, meshes: Record<string, MeshData> = {}): Promise<SynthOutput> {
  const keys = Object.keys(multipliers);
  const truthDesign = applyMultipliers(design, keys, keys.map((k) => Math.log(multipliers[k]!)));
  onProgress?.(0.02, 'Simulating the hidden "real" physics…');
  const truth = await simulateDesign(truthDesign, { payloadModel: 'point', record: true, recordHz: 240 }, meshes);
  const tr = truth.trace!;
  const mech = buildMechanism(truthDesign, meshes);
  const roles = mech.roles;
  if (!roles.pivot || roles.armLength === undefined || roles.armAngle0 === undefined || !roles.arm || !roles.chassis) throw new Error('This mechanism has no pivoting arm to film.');
  const pivot0 = new THREE.Vector3(...roles.pivot);
  const L = roles.armLength;
  const phi0 = roles.armAngle0;
  const armIdx = tr.bodyIds.indexOf(roles.arm);
  const chIdx = tr.bodyIds.indexOf(roles.chassis);
  const P = new THREE.Vector3(), Q = new THREE.Quaternion();
  const toLocal = (bi: number, w: THREE.Vector3) => {
    bodyPoseAt(tr, bi, 0, P, Q);
    return w.clone().sub(P).applyQuaternion(Q.clone().invert());
  };
  const toWorld = (bi: number, t: number, l: THREE.Vector3) => {
    bodyPoseAt(tr, bi, t, P, Q);
    return l.clone().applyQuaternion(Q).add(P);
  };
  const tipL = toLocal(armIdx, pivot0.clone().add(new THREE.Vector3(Math.cos(phi0), Math.sin(phi0), 0).multiplyScalar(L * 0.82)));
  const pivA = toLocal(armIdx, pivot0);
  const chassisLen = design.params.chassisLength ?? 0.3;
  const greenL = toLocal(chIdx, new THREE.Vector3(pivot0.x + Math.min(0.12, chassisLen * 0.35), 0.075, 0));
  const sil = silhouettes(truth, meshes);
  const payW = Math.min(0.2, mech.payload?.size ?? 0.2);
  const fire = fireTime(truth);
  const startT = Math.max(0, fire - 0.3);
  const endT = Math.min(tr.channels.t![tr.frames - 1]!, fire + 1.25);
  const nFrames = Math.floor((endT - startT) * SYNTH_META.captureFps);

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

  const drawScene = (t: number, alpha: number) => {
    ctx.globalAlpha = alpha;
    // robot bodies
    tr.bodyIds.forEach((_, bi) => {
      bodyPoseAt(tr, bi, t, P, Q);
      for (const s of sil[bi] ?? []) {
        ctx.fillStyle = ROLE_COLOR[s.role] ?? '#9aa0a8';
        ctx.beginPath();
        s.poly.forEach(([x, y], k) => {
          const w = new THREE.Vector3(x, y, 0).applyQuaternion(Q).add(P);
          const [u, v] = px(w.x, w.y);
          if (k === 0) ctx.moveTo(u, v); else ctx.lineTo(u, v);
        });
        ctx.closePath();
        ctx.fill();
      }
    });
    // payload: folded blanket bundle
    const x = channelAt(tr, 'payX', t), y = channelAt(tr, 'payY', t);
    if (Number.isFinite(x)) {
      const [u, v] = px(x, y);
      const vx = channelAt(tr, 'payX', t + 0.004) - x, vy = channelAt(tr, 'payY', t + 0.004) - y;
      ctx.save();
      ctx.translate(u, v);
      ctx.rotate(-Math.atan2(vy, vx || 1e-6) * 0.3);
      ctx.fillStyle = '#e8451c';
      const w = payW * VIEW.s, h = 0.045 * VIEW.s;
      ctx.beginPath();
      ctx.roundRect(-w / 2, -h / 2, w, h, 4);
      ctx.fill();
      ctx.fillStyle = '#ff7a3d';
      ctx.fillRect(-w / 2 + 3, -h / 2 + 2, w - 6, h * 0.35);
      ctx.restore();
    }
    // markers
    const dot = (p: THREE.Vector3, c: string, r = 7) => {
      const [u, v] = px(p.x, p.y);
      ctx.fillStyle = c;
      ctx.beginPath();
      ctx.arc(u, v, r, 0, Math.PI * 2);
      ctx.fill();
    };
    dot(toWorld(chIdx, t, greenL), '#16f26a');
    dot(toWorld(armIdx, t, tipL), '#ffe414');
    dot(toWorld(armIdx, t, pivA), '#14dcff', 6);
    ctx.globalAlpha = 1;
  };

  const drawFrame = (i: number) => {
    const t = startT + i / SYNTH_META.captureFps;
    // shop wall and floor
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#2a2723');
    g.addColorStop(1, '#3b352e');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    const [, floorV] = px(0, 0);
    ctx.fillStyle = '#5d4a39';
    ctx.fillRect(0, floorV, W, H - floorV);
    // tape ruler with two magenta marks 500 mm apart
    const [ra] = px(-0.3, 0), [rb] = px(1.3, 0);
    ctx.fillStyle = '#d9d4c7';
    ctx.fillRect(ra, floorV + 3, rb - ra, 8);
    ctx.fillStyle = '#3b3935';
    for (let k = -3; k <= 13; k++) {
      const [u] = px(k * 0.1, 0);
      ctx.fillRect(u - 0.5, floorV + 3, 1, k % 5 === 0 ? 8 : 4);
    }
    for (const xm of [0, 0.5]) {
      const [u] = px(xm, 0);
      ctx.fillStyle = '#ff1fd2';
      ctx.beginPath();
      ctx.arc(u, floorV, 6, 0, Math.PI * 2);
      ctx.fill();
    }
    // motion blur: three sub-frames inside the 1/120 s exposure
    drawScene(t - 0.0028, 0.35);
    drawScene(t - 0.0014, 0.5);
    drawScene(t, 1);
    // sensor noise
    for (let k = 0; k < 900; k++) {
      const v = 30 + rnd() * 60;
      ctx.fillStyle = `rgba(${v},${v},${v},0.25)`;
      ctx.fillRect(rnd() * W, rnd() * H, 2, 2);
    }
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.font = '13px ui-monospace, monospace';
    ctx.fillText(`REC  120 fps slo-mo  ·  frame ${String(i).padStart(3, '0')}`, 16, 24);
    ctx.fillText('rt-v1 · side view · synthetic', 16, H - 14);
  };

  const stream = canvas.captureStream(0);
  const track = stream.getVideoTracks()[0] as MediaStreamTrack & { requestFrame?: () => void };
  const mime = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'].find((m) => MediaRecorder.isTypeSupported(m)) ?? '';
  const rec = new MediaRecorder(stream, { mimeType: mime || undefined, videoBitsPerSecond: 10_000_000 });
  const chunks: Blob[] = [];
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  const done = new Promise<void>((r) => (rec.onstop = () => r()));
  drawFrame(0);
  rec.start();
  // hold the first frame while the encoder spins up (it drops its first few hundred ms)
  for (let k = 0; k < 15; k++) {
    track.requestFrame?.();
    await new Promise((r) => setTimeout(r, 1000 / SYNTH_META.playbackFps));
  }
  const dt = 1000 / SYNTH_META.playbackFps;
  const t0 = performance.now();
  for (let i = 0; i < nFrames; i++) {
    drawFrame(i);
    track.requestFrame?.();
    onProgress?.(0.05 + (0.95 * i) / nFrames, `Rendering frame ${i + 1}/${nFrames}`);
    const wait = t0 + (i + 1) * dt - performance.now();
    await new Promise((r) => setTimeout(r, Math.max(0, wait)));
  }
  await new Promise((r) => setTimeout(r, dt * 2));
  rec.stop();
  await done;
  const blob = new Blob(chunks, { type: mime || 'video/webm' });
  return { url: URL.createObjectURL(blob), blob, meta: SYNTH_META, frames: nFrames, startT, truth };
}

// ---------------------------------------------------------------- tracker

type Cls = 0 | 1 | 2 | 3 | 4 | 5;
/** 1 yellow · 2 cyan · 3 magenta · 4 green · 5 orange/red */
function classify(r: number, g: number, b: number): Cls {
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  if (max < 120) return 0;
  const s = (max - min) / max;
  if (s < 0.5) return 0;
  const d = max - min;
  let h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h *= 60;
  if (h < 0) h += 360;
  if (h >= 44 && h < 72) return 1;
  if (h >= 175 && h < 205) return 2;
  if (h >= 280 && h < 335) return 3;
  if (h >= 115 && h < 165) return 4;
  if (h < 30 || h >= 345) return 5;
  return 0;
}

export interface TrackOutput extends TrackedData {
  /** JPEG object URLs, one per frame, for frame-accurate scrubbing */
  thumbs: string[];
  warnings: string[];
}

/** Track coloured markers frame by frame (requestVideoFrameCallback, no seeking) and convert to measured arm angle + payload path. */
export async function trackFootage(url: string, meta: FootageMeta, onProgress?: (f: number, msg: string) => void): Promise<TrackOutput> {
  const video = document.createElement('video');
  video.src = url;
  video.muted = true;
  video.playsInline = true;
  await new Promise<void>((res, rej) => {
    video.onloadeddata = () => res();
    video.onerror = () => rej(new Error('This video could not be decoded by the browser.'));
  });
  const w = video.videoWidth, h = video.videoHeight;
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  const ctx = cv.getContext('2d', { willReadFrequently: true })!;
  const tw = Math.min(640, w);
  const thumbCv = document.createElement('canvas');
  thumbCv.width = tw;
  thumbCv.height = Math.round((h * tw) / w);
  const tctx = thumbCv.getContext('2d')!;
  type Row = { frame: number; Y?: [number, number]; C?: [number, number]; G?: [number, number]; M: [number, number][]; O?: [number, number]; thumb: Promise<Blob | null> };
  const rows = new Map<number, Row>();
  const blobs = (x: [number, number][]) => x;

  const analyse = (frame: number) => {
    ctx.drawImage(video, 0, 0, w, h);
    const d = ctx.getImageData(0, 0, w, h).data;
    const acc = [0, 1, 2, 3, 4, 5].map(() => ({ x: 0, y: 0, n: 0 }));
    const mag: [number, number][] = [];
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) {
        const k = (y * w + x) * 4;
        const c = classify(d[k]!, d[k + 1]!, d[k + 2]!);
        if (!c) continue;
        const a = acc[c]!;
        a.x += x; a.y += y; a.n++;
        if (c === 3) mag.push([x, y]);
      }
    }
    const cen = (c: number, min = 12): [number, number] | undefined => (acc[c]!.n >= min ? [acc[c]!.x / acc[c]!.n, acc[c]!.y / acc[c]!.n] : undefined);
    // split magenta into two clusters (2-means on x)
    let M: [number, number][] = [];
    if (mag.length >= 20) {
      let c1 = Math.min(...mag.map((p) => p[0])), c2 = Math.max(...mag.map((p) => p[0]));
      for (let it = 0; it < 4; it++) {
        const s = [{ x: 0, y: 0, n: 0 }, { x: 0, y: 0, n: 0 }];
        for (const p of mag) { const j = Math.abs(p[0] - c1) <= Math.abs(p[0] - c2) ? 0 : 1; s[j]!.x += p[0]; s[j]!.y += p[1]; s[j]!.n++; }
        if (!s[0]!.n || !s[1]!.n) break;
        M = [[s[0]!.x / s[0]!.n, s[0]!.y / s[0]!.n], [s[1]!.x / s[1]!.n, s[1]!.y / s[1]!.n]];
        c1 = M[0]![0]; c2 = M[1]![0];
      }
    }
    tctx.drawImage(video, 0, 0, thumbCv.width, thumbCv.height);
    const thumb = new Promise<Blob | null>((r) => thumbCv.toBlob(r, 'image/jpeg', 0.82));
    rows.set(frame, { frame, Y: cen(1), C: cen(2), G: cen(4), M: blobs(M), O: cen(5, 40), thumb });
  };

  const rate = 0.5;
  video.playbackRate = rate;
  const est = Number.isFinite(video.duration) ? video.duration : 6;
  await new Promise<void>((resolve, reject) => {
    const v = video as HTMLVideoElement & { requestVideoFrameCallback?: (cb: (now: number, m: { mediaTime: number }) => void) => number };
    if (!v.requestVideoFrameCallback) {
      reject(new Error('This browser cannot read individual video frames (requestVideoFrameCallback is missing).'));
      return;
    }
    const cb = (_: number, m: { mediaTime: number }) => {
      const frame = Math.round(m.mediaTime * meta.playbackFps);
      if (!rows.has(frame)) analyse(frame);
      onProgress?.(Math.min(0.97, m.mediaTime / est), `Tracking frame ${frame}`);
      if (!video.ended) v.requestVideoFrameCallback!(cb);
    };
    v.requestVideoFrameCallback(cb);
    video.onended = () => resolve();
    video.play().catch(reject);
  });

  const sorted = [...rows.values()].sort((a, b) => a.frame - b.frame);
  const warnings: string[] = [];
  const ok = sorted.filter((r) => r.Y && r.C);
  if (ok.length < 10) throw new Error('Could not find the yellow (arm tip) and cyan (pivot) markers in enough frames.');
  const firstM = sorted.find((r) => r.M.length === 2);
  let pxPerM: number, origin: [number, number];
  if (firstM) {
    const [a, b] = firstM.M as [[number, number], [number, number]];
    pxPerM = Math.hypot(b[0] - a[0], b[1] - a[1]) / meta.rulerM;
    origin = a;
  } else {
    warnings.push('Magenta floor marks not found — scale estimated from frame width (assumes 2 m field of view).');
    pxPerM = w / 2;
    origin = [w / 2, h * 0.85];
  }
  const g0 = ok.find((r) => r.G);
  const refAng = (r: Row) => (r.G && g0 ? Math.atan2(-(r.G[1] - r.C![1]), r.G[0] - r.C![0]) - Math.atan2(-(g0.G![1] - g0.C![1]), g0.G![0] - g0.C![0]) : 0);
  if (!g0) warnings.push('Green chassis marker not found — chassis tilt is not removed from the arm angle.');
  const t: number[] = [], armAngle: number[] = [], marker: TrackedData['marker'] = [];
  let prev: number | null = null;
  for (const r of ok) {
    let a = Math.atan2(-(r.Y![1] - r.C![1]), r.Y![0] - r.C![0]) - refAng(r);
    if (prev === null) a = ((a % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
    else while (a - prev > Math.PI) a -= 2 * Math.PI;
    if (prev !== null) while (prev - a > Math.PI) a += 2 * Math.PI;
    prev = a;
    const tt = r.frame / meta.captureFps;
    t.push(tt);
    armAngle.push(a);
    marker.push({ t: tt, u: r.Y![0], v: r.Y![1] });
  }
  const payload = sorted.filter((r) => r.O).map((r) => ({ t: r.frame / meta.captureFps, x: (r.O![0] - origin[0]) / pxPerM + meta.rulerOrigin[0], y: (origin[1] - r.O![1]) / pxPerM + meta.rulerOrigin[1] }));
  // release: θ = ½αt² ⇒ crossing θ₁ at t₁ and 4θ₁ at t₂ gives t_rel ≈ 2t₁ − t₂
  const a0 = armAngle.slice(0, 5).reduce((s, v) => s + v, 0) / Math.min(5, armAngle.length);
  const cross = (th: number) => {
    for (let i = 1; i < armAngle.length; i++) {
      if (Math.abs(armAngle[i]! - a0) >= th) {
        const p0 = Math.abs(armAngle[i - 1]! - a0), p1 = Math.abs(armAngle[i]! - a0);
        return t[i - 1]! + ((th - p0) / Math.max(1e-9, p1 - p0)) * (t[i]! - t[i - 1]!);
      }
    }
    return null;
  };
  const t1 = cross((0.8 * Math.PI) / 180), t2 = cross((3.2 * Math.PI) / 180);
  const releaseT = t1 !== null && t2 !== null ? Math.max(0, 2 * t1 - t2) : t1 ?? 0;
  if (t1 === null) warnings.push('The arm never moved more than 1° — no release detected.');
  onProgress?.(0.99, 'Encoding frames…');
  const thumbs = (await Promise.all(sorted.map((r) => r.thumb))).map((b) => (b ? URL.createObjectURL(b) : ''));
  return {
    fps: meta.captureFps,
    t,
    armAngle,
    marker,
    payload,
    pxPerM,
    pivotPx: ok[0]!.C!,
    releaseT,
    engine: 'colour-marker tracker (TypeScript, per-frame via requestVideoFrameCallback)',
    frames: sorted.length,
    width: w,
    height: h,
    thumbs,
    warnings,
  };
}

export function toMeasured(tr: TrackedData): MeasuredTest {
  return { t: tr.t, armAngle: tr.armAngle, payload: tr.payload.filter((_, i) => i % 3 === 0), releaseT: tr.releaseT, fps: tr.fps };
}

export interface MeasuredEvent { t: number; frame: number; kind: string; label: string }

/** Events read directly off the measured curves (source: measured). */
export function measuredEvents(tr: TrackedData): MeasuredEvent[] {
  const ev: MeasuredEvent[] = [];
  const f = (t: number) => Math.round(t * tr.fps);
  ev.push({ t: tr.releaseT, frame: f(tr.releaseT), kind: 'latch-released', label: 'Arm starts to move' });
  // arm stop: first local extremum of the angle after release
  const a = tr.armAngle;
  for (let i = 2; i < a.length - 2; i++) {
    if (tr.t[i]! <= tr.releaseT + 0.02) continue;
    const d1 = a[i]! - a[i - 1]!, d2 = a[i + 1]! - a[i]!;
    if (d1 * d2 < 0 || Math.abs(d2) < Math.abs(d1) * 0.25) {
      ev.push({ t: tr.t[i]!, frame: f(tr.t[i]!), kind: 'arm-hit-stop', label: 'Arm hits the stop' });
      break;
    }
  }
  const p = tr.payload;
  if (p.length > 4) {
    let peak = 0;
    for (let i = 1; i < p.length; i++) if (p[i]!.y > p[peak]!.y) peak = i;
    // touchdown: first sample after the apex that comes within 2 cm of the bundle's resting height
    const rest = Math.min(...p.slice(-8).map((q) => q.y));
    for (let i = peak; i < p.length; i++) {
      if (p[i]!.y < rest + 0.02) {
        ev.push({ t: p[i]!.t, frame: f(p[i]!.t), kind: 'blanket-landed', label: `Blanket lands at ${(p[i]!.x * 1000).toFixed(0)} mm` });
        break;
      }
    }
  }
  return ev.sort((x, y) => x.t - y.t);
}
