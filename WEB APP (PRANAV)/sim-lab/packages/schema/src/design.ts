import { z } from 'zod';
import YAML from 'yaml';
import { MaterialName, Source, Vec3 } from './mechanism';

export const ConceptType = z.enum(['band-arm', 'spring-hook', 'cord-latch', 'tip-tray', 'flywheel', 'cam', 'counterweight', 'pneumatic']);
export type ConceptType = z.infer<typeof ConceptType>;

export const CONCEPTS: Record<ConceptType, { label: string; blurb: string }> = {
  'band-arm': { label: 'Band arm + servo latch', blurb: 'Rubber bands pull a pivoting arm; a servo pin holds it cocked.' },
  'spring-hook': { label: 'Spring arm + radial hook', blurb: 'Extension spring drives the arm; the blanket hangs on a hook that lets go at a set angle.' },
  'cord-latch': { label: 'Cord latch', blurb: 'A cord holds the cocked arm; a servo releases the cord loop.' },
  'tip-tray': { label: 'Tip tray', blurb: 'Short arm with a deep tray that tips the blanket out at the stop.' },
  flywheel: { label: 'Flywheel + clutch', blurb: 'A DC motor spins a flywheel; a dog clutch dumps its energy into the arm.' },
  cam: { label: 'Cam-driven', blurb: 'A geared motor turns a snail cam that winds a torsion spring, then drops it.' },
  counterweight: { label: 'Counterweight', blurb: 'A falling counterweight on the short side swings the arm (trebuchet-like).' },
  pneumatic: { label: 'Pneumatic', blurb: 'A charged air cylinder pushes the arm through its stroke.' },
};

export interface ParamDef {
  key: string;
  label: string;
  /** SI unit of the stored value. */
  unit: string;
  /** Display unit and factor (display = value * factor). */
  display: { unit: string; factor: number; digits?: number };
  min: number;
  max: number;
  default: number;
  group: 'geometry' | 'energy' | 'release' | 'payload' | 'chassis' | 'actuator' | 'fabrication';
  concepts: ConceptType[] | 'all';
  /** Included in Monte Carlo tolerance variation (relative 1σ). */
  tolerance?: number;
  /** Fittable by self-calibration. */
  calibratable?: boolean;
}

const D = (unit: string, factor = 1, digits = 1) => ({ unit, factor, digits });
const deg = D('°', 180 / Math.PI, 0);
const mm = D('mm', 1000, 0);
const g = D('g', 1000, 0);

export const PARAMS: ParamDef[] = [
  { key: 'armLength', label: 'Arm length', unit: 'm', display: mm, min: 0.12, max: 0.6, default: 0.32, group: 'geometry', concepts: 'all', tolerance: 0.003 },
  { key: 'armWidth', label: 'Arm width', unit: 'm', display: mm, min: 0.012, max: 0.06, default: 0.024, group: 'geometry', concepts: 'all' },
  { key: 'armThickness', label: 'Arm thickness', unit: 'm', display: mm, min: 0.004, max: 0.03, default: 0.008, group: 'geometry', concepts: 'all' },
  { key: 'pivotHeight', label: 'Pivot height', unit: 'm', display: mm, min: 0.08, max: 0.4, default: 0.2, group: 'geometry', concepts: 'all' },
  { key: 'cockAngle', label: 'Cocked angle', unit: 'rad', display: deg, min: (150 * Math.PI) / 180, max: (240 * Math.PI) / 180, default: (205 * Math.PI) / 180, group: 'geometry', concepts: 'all', tolerance: 0.01 },
  { key: 'stopAngle', label: 'Stop angle', unit: 'rad', display: deg, min: (90 * Math.PI) / 180, max: (160 * Math.PI) / 180, default: (125 * Math.PI) / 180, group: 'geometry', concepts: 'all', tolerance: 0.01 },
  { key: 'trayDepth', label: 'Tray depth', unit: 'm', display: mm, min: 0.03, max: 0.12, default: 0.05, group: 'geometry', concepts: 'all' },
  { key: 'infill', label: 'Infill', unit: '', display: D('%', 100, 0), min: 0.1, max: 1, default: 0.3, group: 'fabrication', concepts: 'all' },

  { key: 'chassisLength', label: 'Chassis length', unit: 'm', display: mm, min: 0.18, max: 0.6, default: 0.3, group: 'chassis', concepts: 'all' },
  { key: 'chassisWidth', label: 'Chassis width', unit: 'm', display: mm, min: 0.12, max: 0.4, default: 0.22, group: 'chassis', concepts: 'all' },
  { key: 'ballast', label: 'Chassis ballast', unit: 'kg', display: g, min: 0, max: 2, default: 0.4, group: 'chassis', concepts: 'all', tolerance: 0.02 },
  { key: 'pivotX', label: 'Pivot position (fore/aft)', unit: 'm', display: mm, min: -0.2, max: 0.2, default: 0, group: 'chassis', concepts: 'all' },

  { key: 'bandCount', label: 'Band count', unit: '', display: D('', 1, 0), min: 1, max: 12, default: 4, group: 'energy', concepts: ['band-arm', 'cord-latch', 'tip-tray'] },
  { key: 'bandK', label: 'Band stiffness (each)', unit: 'N/m', display: D('N/mm', 0.001, 3), min: 10, max: 600, default: 35, group: 'energy', concepts: ['band-arm', 'cord-latch', 'tip-tray'], tolerance: 0.08, calibratable: true },
  { key: 'bandRest', label: 'Band rest length', unit: 'm', display: mm, min: 0.05, max: 0.4, default: 0.16, group: 'energy', concepts: ['band-arm', 'cord-latch', 'tip-tray'], tolerance: 0.02 },
  { key: 'bandArmFrac', label: 'Band attach (fraction of arm)', unit: '', display: D('', 1, 2), min: 0.2, max: 0.9, default: 0.55, group: 'energy', concepts: ['band-arm', 'cord-latch', 'tip-tray', 'spring-hook', 'pneumatic'] },
  { key: 'anchorX', label: 'Spring anchor X', unit: 'm', display: mm, min: -0.05, max: 0.3, default: 0.14, group: 'energy', concepts: ['band-arm', 'cord-latch', 'tip-tray', 'spring-hook', 'pneumatic'] },
  { key: 'anchorY', label: 'Spring anchor height', unit: 'm', display: mm, min: 0.1, max: 0.7, default: 0.42, group: 'energy', concepts: ['band-arm', 'cord-latch', 'tip-tray', 'spring-hook', 'pneumatic'] },

  { key: 'springK', label: 'Spring rate', unit: 'N/m', display: D('N/mm', 0.001, 3), min: 50, max: 4000, default: 300, group: 'energy', concepts: ['spring-hook'], tolerance: 0.05, calibratable: true },
  { key: 'springRest', label: 'Spring free length', unit: 'm', display: mm, min: 0.04, max: 0.4, default: 0.18, group: 'energy', concepts: ['spring-hook'] },
  { key: 'torsionK', label: 'Torsion spring rate', unit: 'N·m/rad', display: D('N·m/rad', 1, 2), min: 0.2, max: 20, default: 3, group: 'energy', concepts: ['cam'], tolerance: 0.05, calibratable: true },

  { key: 'flywheelRadius', label: 'Flywheel radius', unit: 'm', display: mm, min: 0.03, max: 0.14, default: 0.08, group: 'energy', concepts: ['flywheel'] },
  { key: 'flywheelMass', label: 'Flywheel mass', unit: 'kg', display: g, min: 0.1, max: 3, default: 1.2, group: 'energy', concepts: ['flywheel'] },
  { key: 'motorStall', label: 'Motor stall torque', unit: 'N·m', display: D('N·m', 1, 3), min: 0.02, max: 2, default: 0.12, group: 'actuator', concepts: ['flywheel', 'cam'], tolerance: 0.06, calibratable: true },
  { key: 'motorRpm', label: 'Motor no-load speed', unit: 'rad/s', display: D('rpm', 60 / (2 * Math.PI), 0), min: 50, max: 2000, default: 1250, group: 'actuator', concepts: ['flywheel', 'cam'], tolerance: 0.04 },
  { key: 'gearRatio', label: 'Gear ratio', unit: '', display: D(':1', 1, 1), min: 1, max: 300, default: 6, group: 'actuator', concepts: ['flywheel', 'cam'] },
  { key: 'spinTime', label: 'Spin-up time', unit: 's', display: D('s', 1, 2), min: 0.2, max: 4, default: 2.5, group: 'actuator', concepts: ['flywheel'] },

  { key: 'counterweightMass', label: 'Counterweight', unit: 'kg', display: g, min: 0.2, max: 8, default: 4, group: 'energy', concepts: ['counterweight'], tolerance: 0.01 },
  { key: 'counterweightArm', label: 'Counterweight lever', unit: 'm', display: mm, min: 0.04, max: 0.25, default: 0.12, group: 'energy', concepts: ['counterweight'] },

  { key: 'pistonBore', label: 'Piston bore', unit: 'm', display: mm, min: 0.008, max: 0.04, default: 0.02, group: 'energy', concepts: ['pneumatic'] },
  { key: 'pistonPressure', label: 'Charge pressure (gauge)', unit: 'Pa', display: D('bar', 1e-5, 1), min: 1e5, max: 8e5, default: 4e5, group: 'energy', concepts: ['pneumatic'], tolerance: 0.05, calibratable: true },
  { key: 'pistonStroke', label: 'Stroke', unit: 'm', display: mm, min: 0.03, max: 0.2, default: 0.08, group: 'energy', concepts: ['pneumatic'] },

  { key: 'servoStall', label: 'Servo stall torque', unit: 'N·m', display: D('N·m', 1, 2), min: 0.05, max: 3, default: 0.18, group: 'release', concepts: 'all', tolerance: 0.08 },
  { key: 'latchRadius', label: 'Latch lever (from pivot)', unit: 'm', display: mm, min: 0.02, max: 0.3, default: 0.06, group: 'release', concepts: 'all' },
  { key: 'latchFriction', label: 'Latch pin friction μ', unit: '', display: D('', 1, 2), min: 0.05, max: 0.8, default: 0.25, group: 'release', concepts: 'all', tolerance: 0.15, calibratable: true },
  { key: 'latchCapacity', label: 'Latch holding capacity', unit: 'N', display: D('N', 1, 0), min: 10, max: 2000, default: 400, group: 'release', concepts: 'all', tolerance: 0.1 },
  { key: 'hookReleaseAngle', label: 'Hook release angle', unit: 'rad', display: deg, min: (100 * Math.PI) / 180, max: (175 * Math.PI) / 180, default: (140 * Math.PI) / 180, group: 'release', concepts: ['spring-hook'], tolerance: 0.01 },
  { key: 'pivotDamping', label: 'Pivot friction (viscous)', unit: 'N·m·s/rad', display: D('mN·m·s', 1000, 1), min: 0, max: 0.05, default: 0.002, group: 'release', concepts: 'all', tolerance: 0.3, calibratable: true },

  { key: 'payloadMass', label: 'Blanket mass', unit: 'kg', display: g, min: 0.05, max: 1.5, default: 0.3, group: 'payload', concepts: 'all', tolerance: 0.03 },
  { key: 'blanketSize', label: 'Blanket side', unit: 'm', display: mm, min: 0.2, max: 1.2, default: 0.4064, group: 'payload', concepts: 'all' },
  { key: 'payloadCd', label: 'Folded bundle Cd', unit: '', display: D('', 1, 2), min: 0.5, max: 2, default: 1.05, group: 'payload', concepts: 'all', tolerance: 0.1 },
  { key: 'targetDistance', label: 'Target distance', unit: 'm', display: D('m', 1, 2), min: 0.5, max: 10, default: 3, group: 'payload', concepts: 'all' },
];

export const PARAM_BY_KEY: Record<string, ParamDef> = Object.fromEntries(PARAMS.map((p) => [p.key, p]));

export function paramsFor(concept: ConceptType): ParamDef[] {
  return PARAMS.filter((p) => p.concepts === 'all' || p.concepts.includes(concept));
}

/** Concept-specific starting points where the global default would not make sense. */
export const CONCEPT_DEFAULTS: Partial<Record<ConceptType, Record<string, number>>> = {
  cam: { gearRatio: 120, motorStall: 0.15 },
  flywheel: { gearRatio: 6 },
  'tip-tray': { armLength: 0.24, trayDepth: 0.08, bandCount: 5 },
  counterweight: { ballast: 0.9 },
  pneumatic: { ballast: 0.8 },
};

export function defaultParams(concept: ConceptType): Record<string, number> {
  return { ...Object.fromEntries(paramsFor(concept).map((p) => [p.key, p.default])), ...(CONCEPT_DEFAULTS[concept] ?? {}) };
}

export function formatParam(key: string, value: number): string {
  const d = PARAM_BY_KEY[key];
  if (!d) return String(value);
  const v = value * d.display.factor;
  return `${v.toFixed(d.display.digits ?? 1)}${d.display.unit ? (d.display.unit === '°' || d.display.unit === '%' || d.display.unit.startsWith(':') ? '' : ' ') + d.display.unit : ''}`;
}

export const CustomPart = z.object({
  id: z.string(),
  name: z.string(),
  /** Asset id of an uploaded mesh (STL/OBJ/3MF). */
  meshId: z.string(),
  /** How the uploaded part is used in the twin. */
  role: z.enum(['arm', 'payload', 'addon']),
  material: MaterialName.default('PLA'),
  infill: z.number().min(0).max(1).default(0.3),
  /** Mesh units → metres (STL is usually mm → 0.001). */
  scale: z.number().positive().default(0.001),
  offset: Vec3.default([0, 0, 0]),
  /** Drag coefficient override for aero (payload / arm). */
  cd: z.number().positive().optional(),
});
export type CustomPart = z.infer<typeof CustomPart>;

export const DesignFile = z.object({
  id: z.string(),
  name: z.string(),
  label: z.string().default('V?'),
  parentId: z.string().nullable().default(null),
  concept: ConceptType,
  params: z.record(z.string(), z.number()),
  /** 0..1 confidence for inferred parameters (from photo → twin). */
  confidence: z.record(z.string(), z.number().min(0).max(1)).default({}),
  paramSource: z.record(z.string(), Source).default({}),
  customParts: z.array(CustomPart).default([]),
  changeSummary: z.string().default(''),
  notes: z.string().default(''),
  tested: z.boolean().default(false),
  author: z.enum(['human', 'inventor', 'engineer', 'critic', 'calibration', 'twin']).default('human'),
});
export type DesignFile = z.infer<typeof DesignFile>;

/** Fill in defaults for every parameter of the design's concept and clamp to bounds. */
export function normalizeDesign(d: DesignFile): DesignFile {
  const params: Record<string, number> = {};
  for (const p of paramsFor(d.concept)) {
    const v = d.params[p.key];
    params[p.key] = clamp(Number.isFinite(v) ? (v as number) : p.default, p.min, p.max);
  }
  return { ...d, params };
}

export function clamp(v: number, lo: number, hi: number) {
  return Math.min(hi, Math.max(lo, v));
}

export function designToYaml(d: DesignFile): string {
  const doc = {
    id: d.id,
    name: d.name,
    label: d.label,
    parent: d.parentId,
    concept: d.concept,
    author: d.author,
    change: d.changeSummary || undefined,
    params: Object.fromEntries(Object.entries(d.params).map(([k, v]) => [k, Number(v.toPrecision(5))])),
    confidence: Object.keys(d.confidence).length ? d.confidence : undefined,
    customParts: d.customParts.length ? d.customParts : undefined,
    notes: d.notes || undefined,
  };
  return '# Iteration Lab design file — SI units (m, kg, N, rad)\n' + YAML.stringify(doc);
}

export function designFromYaml(text: string): DesignFile {
  const raw = YAML.parse(text) as Record<string, unknown>;
  return normalizeDesign(
    DesignFile.parse({
      id: raw.id ?? `d-${Math.random().toString(36).slice(2, 8)}`,
      name: raw.name ?? 'Imported design',
      label: raw.label ?? 'V?',
      parentId: raw.parent ?? null,
      concept: raw.concept,
      params: raw.params ?? {},
      confidence: raw.confidence ?? {},
      customParts: raw.customParts ?? [],
      changeSummary: raw.change ?? '',
      notes: raw.notes ?? '',
      author: raw.author ?? 'human',
    }),
  );
}

export interface ParamDiff {
  key: string;
  label: string;
  from: number | undefined;
  to: number | undefined;
}

export function diffDesigns(a: DesignFile, b: DesignFile): { conceptChanged: boolean; params: ParamDiff[] } {
  const keys = new Set([...Object.keys(a.params), ...Object.keys(b.params)]);
  const params: ParamDiff[] = [];
  for (const key of keys) {
    const x = a.params[key];
    const y = b.params[key];
    if (x === undefined || y === undefined || Math.abs(x - y) > 1e-9 * Math.max(1, Math.abs(x))) {
      params.push({ key, label: PARAM_BY_KEY[key]?.label ?? key, from: x, to: y });
    }
  }
  return { conceptChanged: a.concept !== b.concept, params };
}
