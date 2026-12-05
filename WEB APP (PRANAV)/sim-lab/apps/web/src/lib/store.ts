import { create } from 'zustand';
import { DesignFile, normalizeDesign, defaultParams, type MonteCarloSummary, type MeshData, type CalibrationExplanation, type Forensics, type VideoEvents } from '@lab/schema';
import { scoreDesign, DEFAULT_GOALS, type Goals, type SimResult, type McRun } from '@lab/sim';
import exampleProject from '@examples/blanket-launcher/project.json';
import { simulateDesign, monteCarloDesign } from './simPool';
import type { CadAsset } from './cad';
import type { AiEnvelope, TwinInference, GoalSpec } from '@lab/schema';
import type { AgentEvent } from '@lab/agents';
import type { FootageMeta, TrackOutput } from './footage';

export interface CaptureImage {
  id: string;
  name: string;
  url: string;
  /** base64 (no data: prefix) for the AI request */
  data: string;
  mediaType: string;
  kind: 'photo' | 'sketch';
  example?: boolean;
}

export type Stage = 'capture' | 'understand' | 'imagine' | 'prove' | 'make' | 'learn';
export type Tab = Stage | 'home' | 'lab' | 'schematic';
export const STAGES: { id: Stage; label: string; verb: string; blurb: string }[] = [
  { id: 'capture', label: 'Capture', verb: 'physical → digital', blurb: 'Photos, sketches, voice and test footage of the real thing.' },
  { id: 'understand', label: 'Understand', verb: 'digital twin', blurb: 'The twin is rebuilt, compared with reality and the failure explained.' },
  { id: 'imagine', label: 'Imagine', verb: 'AI reasoning', blurb: 'Agents invent structurally different machines.' },
  { id: 'prove', label: 'Prove', verb: 'physics decides', blurb: 'Every claim is a simulation, never an assertion.' },
  { id: 'make', label: 'Make', verb: 'digital → physical', blurb: 'Plates, BOM, assembly guide and control code.' },
  { id: 'learn', label: 'Learn', verb: 'back to digital', blurb: 'New footage recalibrates the twin.' },
];

export interface RealTest {
  id: string;
  designId: string;
  videoUrl: string | null;
  fps: number;
  note: string;
  groundTruth?: { multipliers: Record<string, number>; explanation: string };
  tracked?: TrackOutput;
  events?: AiEnvelope<VideoEvents>;
  meta?: FootageMeta;
  /** sim time of video frame 0 (synthetic footage only) */
  startT?: number;
  synthetic?: boolean;
  status?: string;
}

export interface TrackedData {
  fps: number;
  t: number[];
  armAngle: number[];
  marker: { t: number; u: number; v: number }[];
  payload: { t: number; x: number; y: number }[];
  pxPerM: number;
  pivotPx: [number, number];
  releaseT: number;
  engine: string;
  frames: number;
  /** frame size */
  width: number;
  height: number;
}

export interface Calibration {
  designId: string;
  testId: string;
  keys: string[];
  fitted: Record<string, number>;
  before: number;
  after: number;
  history: number[];
  explanation?: CalibrationExplanation;
  at: number;
}

export interface Goal {
  goals: Goals;
  text: string;
}

interface LabState {
  projectName: string;
  projectBlurb: string;
  designs: DesignFile[];
  selectedId: string;
  compareIds: string[];
  tab: Tab;
  stageReached: number;
  results: Record<string, SimResult>;
  pending: Record<string, boolean>;
  mc: Record<string, MonteCarloSummary>;
  mcProgress: Record<string, { done: number; n: number; runs: McRun[] }>;
  testsSaved: number;
  goals: Goals;
  goalText: string;
  meshes: Record<string, MeshData>;
  cad: CadAsset[];
  realTests: RealTest[];
  calibrations: Calibration[];
  forensics: Record<string, AiEnvelope<Forensics>>;
  capture: { images: CaptureImage[]; notes: string };
  twin: AiEnvelope<TwinInference> | null;
  goalSpec: { spec: GoalSpec; origin: string } | null;
  agentFeed: AgentEvent[];
  agentRunning: boolean;
  playback: { t: number; playing: boolean; speed: number; focusPart: string | null };
  makeTab: string;
  setMakeTab: (t: string) => void;
  /** Scripted command for presentation mode; views pick up the ones they handle. */
  demo: { name: string; n: number; done: boolean } | null;
  demoCmd: (name: string) => void;
  demoDone: (n: number) => void;
  overlays: { forces: boolean; springs: boolean; trails: boolean; dof: boolean; ghost: boolean; stress: boolean };
  presenting: boolean;
  caption: string | null;
  offline: boolean;
  aiStatus: { available: boolean; model?: string; checked: boolean };

  select: (id: string) => void;
  setTab: (t: Tab) => void;
  toggleCompare: (id: string) => void;
  setCompare: (ids: string[]) => void;
  addDesign: (d: DesignFile) => string;
  updateDesign: (id: string, patch: Partial<DesignFile>) => void;
  ensureResult: (id: string, force?: boolean) => Promise<SimResult | null>;
  runMonteCarlo: (id: string, n?: number) => Promise<MonteCarloSummary | null>;
  score: (id: string) => number | null;
  setPlayback: (p: Partial<LabState['playback']>) => void;
  setOverlay: (k: keyof LabState['overlays'], v: boolean) => void;
  addMesh: (id: string, m: MeshData) => void;
  addCad: (a: CadAsset) => void;
  updateCad: (id: string, patch: Partial<CadAsset>) => void;
  removeCad: (id: string) => void;
  setRealTest: (id: string, patch: Partial<RealTest>) => void;
  addRealTest: (t: RealTest) => void;
  addCalibration: (c: Calibration) => void;
  setForensics: (designId: string, f: AiEnvelope<Forensics>) => void;
  addImage: (i: CaptureImage) => void;
  removeImage: (id: string) => void;
  setNotes: (n: string) => void;
  setTwin: (t: AiEnvelope<TwinInference> | null) => void;
  setGoalSpec: (g: LabState['goalSpec']) => void;
  pushAgent: (e: AgentEvent) => void;
  clearAgents: () => void;
  setAgentRunning: (r: boolean) => void;
  setGoals: (g: Goals, text: string) => void;
  bumpTests: (n: number) => void;
  setPresenting: (p: boolean) => void;
  setCaption: (c: string | null) => void;
  setOffline: (o: boolean) => void;
  setAiStatus: (s: LabState['aiStatus']) => void;
}

const ex = exampleProject as unknown as {
  name: string;
  description: string;
  target: { distance: number; radius: number };
  iterations: (Partial<DesignFile> & { id: string; concept: DesignFile['concept']; params: Record<string, number> })[];
  realTests: { id: string; designId: string; video: string; fps: number; note: string; groundTruth: RealTest['groundTruth'] }[];
};

export function exampleDesigns(): DesignFile[] {
  return ex.iterations.map((it) =>
    normalizeDesign(DesignFile.parse({ ...it, params: { ...defaultParams(it.concept), ...it.params, targetDistance: ex.target.distance } })),
  );
}

export const useLab = create<LabState>((set, get) => ({
  projectName: ex.name,
  projectBlurb: ex.description,
  designs: exampleDesigns(),
  selectedId: 'v1',
  compareIds: ['v1', 'v4'],
  tab: 'home',
  stageReached: 0,
  results: {},
  pending: {},
  mc: {},
  mcProgress: {},
  testsSaved: 0,
  goals: { ...DEFAULT_GOALS, target: ex.target.distance },
  goalText: 'Land the blanket on the 3 m target, fully opened, without tipping — and keep it under 350 g of filament.',
  meshes: {},
  cad: [],
  realTests: ex.realTests.map((r) => ({ id: r.id, designId: r.designId, videoUrl: null, fps: r.fps, note: r.note, groundTruth: r.groundTruth })),
  calibrations: [],
  forensics: {},
  capture: { images: [], notes: '' },
  twin: null,
  goalSpec: null,
  agentFeed: [],
  agentRunning: false,
  playback: { t: 0, playing: false, speed: 1, focusPart: null },
  makeTab: 'plates',
  setMakeTab: (t) => set({ makeTab: t }),
  demo: null,
  demoCmd: (name) => set({ demo: { name, n: (get().demo?.n ?? 0) + 1, done: false } }),
  demoDone: (n) => { const d = get().demo; if (d && d.n === n) set({ demo: { ...d, done: true } }); },
  overlays: { forces: true, springs: true, trails: true, dof: false, ghost: false, stress: true },
  presenting: false,
  caption: null,
  offline: false,
  aiStatus: { available: false, checked: false },

  select: (id) => set({ selectedId: id, playback: { ...get().playback, t: 0, focusPart: null } }),
  setTab: (tab) => {
    const idx = STAGES.findIndex((s) => s.id === tab);
    set({ tab, stageReached: Math.max(get().stageReached, idx) });
  },
  toggleCompare: (id) => {
    const c = get().compareIds;
    set({ compareIds: c.includes(id) ? c.filter((x) => x !== id) : [...c, id].slice(-4) });
  },
  setCompare: (ids) => set({ compareIds: ids.slice(0, 4) }),
  addDesign: (d) => {
    const n = get().designs.length + 1;
    const design = normalizeDesign({ ...d, label: d.label && d.label !== 'V?' ? d.label : `V${n}` });
    set({ designs: [...get().designs.filter((x) => x.id !== design.id), design] });
    return design.id;
  },
  updateDesign: (id, patch) => {
    set({
      designs: get().designs.map((d) => (d.id === id ? normalizeDesign({ ...d, ...patch }) : d)),
      results: Object.fromEntries(Object.entries(get().results).filter(([k]) => k !== id)),
      mc: Object.fromEntries(Object.entries(get().mc).filter(([k]) => k !== id)),
    });
  },
  ensureResult: async (id, force = false) => {
    const s = get();
    if (!force && s.results[id]) return s.results[id]!;
    if (s.pending[id]) {
      // wait for the in-flight run
      for (let i = 0; i < 600; i++) {
        await new Promise((r) => setTimeout(r, 50));
        const r = get().results[id];
        if (r) return r;
      }
      return null;
    }
    const d = s.designs.find((x) => x.id === id);
    if (!d) return null;
    set({ pending: { ...get().pending, [id]: true } });
    try {
      const r = await simulateDesign(d, { payloadModel: 'cloth', record: true }, get().meshes);
      set({ results: { ...get().results, [id]: r }, testsSaved: get().testsSaved + 1 });
      return r;
    } finally {
      set({ pending: { ...get().pending, [id]: false } });
    }
  },
  runMonteCarlo: async (id, n = 500) => {
    const d = get().designs.find((x) => x.id === id);
    if (!d) return null;
    set({ mcProgress: { ...get().mcProgress, [id]: { done: 0, n, runs: [] } } });
    const summary = await monteCarloDesign(d, n, 1, get().meshes, (done, runs) => set({ mcProgress: { ...get().mcProgress, [id]: { done, n, runs: [...runs] } } }));
    set({ mc: { ...get().mc, [id]: summary }, testsSaved: get().testsSaved + n });
    return summary;
  },
  score: (id) => {
    const r = get().results[id];
    if (!r) return null;
    return scoreDesign(r.metrics, get().goals, get().mc[id]).score;
  },
  setPlayback: (p) => set({ playback: { ...get().playback, ...p } }),
  setOverlay: (k, v) => set({ overlays: { ...get().overlays, [k]: v } }),
  addMesh: (id, m) => set({ meshes: { ...get().meshes, [id]: m } }),
  addCad: (a) => set({ cad: [...get().cad, a] }),
  updateCad: (id, patch) => set({ cad: get().cad.map((c) => (c.id === id ? { ...c, ...patch } : c)) }),
  removeCad: (id) => set({ cad: get().cad.filter((c) => c.id !== id) }),
  setRealTest: (id, patch) => set({ realTests: get().realTests.map((t) => (t.id === id ? { ...t, ...patch } : t)) }),
  addRealTest: (t) => set({ realTests: [...get().realTests, t] }),
  addCalibration: (c) => set({ calibrations: [...get().calibrations, c] }),
  setForensics: (designId, f) => set({ forensics: { ...get().forensics, [designId]: f } }),
  addImage: (i) => set({ capture: { ...get().capture, images: [...get().capture.images.filter((x) => x.id !== i.id), i] } }),
  removeImage: (id) => set({ capture: { ...get().capture, images: get().capture.images.filter((x) => x.id !== id) } }),
  setNotes: (notes) => set({ capture: { ...get().capture, notes } }),
  setTwin: (twin) => set({ twin }),
  setGoalSpec: (goalSpec) => set({ goalSpec }),
  pushAgent: (e) => set({ agentFeed: [...get().agentFeed, e] }),
  clearAgents: () => set({ agentFeed: [] }),
  setAgentRunning: (agentRunning) => set({ agentRunning }),
  setGoals: (goals, text) => set({ goals, goalText: text }),
  bumpTests: (n) => set({ testsSaved: get().testsSaved + n }),
  setPresenting: (presenting) => set({ presenting }),
  setCaption: (caption) => set({ caption }),
  setOffline: (offline) => set({ offline }),
  setAiStatus: (aiStatus) => set({ aiStatus }),
}));

export const selectedDesign = () => {
  const s = useLab.getState();
  return s.designs.find((d) => d.id === s.selectedId) ?? s.designs[0]!;
};
