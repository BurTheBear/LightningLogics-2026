import { z } from 'zod';
import { ConceptType } from './design';

/** Every AI endpoint returns this envelope so the UI can show provenance. */
export interface AiEnvelope<T> {
  ok: boolean;
  data?: T;
  error?: string;
  /** live = Claude call; cache = recorded demo fixture; fallback = deterministic rules (no key, no fixture). */
  origin: 'live' | 'cache' | 'fallback';
  model?: string;
  attempts: number;
  /** Raw text kept when validation failed, never silently dropped. */
  raw?: string;
}

const Conf = z.number().min(0).max(1);

export const TwinInference = z.object({
  concept: ConceptType,
  summary: z.string(),
  reference: z.object({
    kind: z.enum(['coin', 'ruler', 'card', 'none']),
    realSizeMm: z.number().positive().nullable(),
    note: z.string(),
  }),
  params: z.array(z.object({ key: z.string(), value: z.number(), confidence: Conf, reasoning: z.string() })),
  parts: z.array(
    z.object({
      name: z.string(),
      kind: z.enum(['arm', 'chassis', 'wheel', 'band', 'spring', 'servo', 'motor', 'hook', 'tray', 'latch', 'battery', 'controller', 'flywheel', 'cam', 'counterweight', 'piston', 'other']),
      /** Normalised image bbox [x, y, w, h] in 0..1 on the first photo. */
      bbox: z.tuple([z.number(), z.number(), z.number(), z.number()]).nullable(),
      confidence: Conf,
    }),
  ),
  assumptions: z.array(z.string()),
});
export type TwinInference = z.infer<typeof TwinInference>;

export const VideoEventKind = z.enum(['latch-released', 'arm-hit-stop', 'chassis-lifted', 'blanket-snagged', 'blanket-released', 'blanket-landed', 'hook-slipped', 'tipped', 'other']);

export const VideoEvents = z.object({
  events: z.array(
    z.object({ frame: z.number().int().nonnegative(), t: z.number(), kind: VideoEventKind, label: z.string(), confidence: Conf, evidence: z.string() }),
  ),
  notes: z.string(),
});
export type VideoEvents = z.infer<typeof VideoEvents>;

const Evidence = z.object({ quantity: z.string(), value: z.number(), unit: z.string(), source: z.enum(['simulated', 'measured', 'ai_estimate']) });

export const ForensicClaim = z.object({
  title: z.string(),
  statement: z.string(),
  t: z.number(),
  frame: z.number().int().nonnegative(),
  partId: z.string(),
  evidence: z.array(Evidence).min(1),
  confidence: Conf,
});
export type ForensicClaim = z.infer<typeof ForensicClaim>;

export const Forensics = z.object({
  rootCause: ForensicClaim,
  contributing: z.array(ForensicClaim),
  recommendations: z.array(z.string()),
});
export type Forensics = z.infer<typeof Forensics>;

export const CalibrationExplanation = z.object({
  headline: z.string(),
  findings: z.array(z.object({ key: z.string(), nominal: z.number(), fitted: z.number(), interpretation: z.string() })),
  nextSteps: z.array(z.string()),
});
export type CalibrationExplanation = z.infer<typeof CalibrationExplanation>;

export const GoalSpec = z.object({
  summary: z.string(),
  objectives: z.array(z.object({ metric: z.string(), direction: z.enum(['max', 'min']), weight: z.number().min(0) })),
  constraints: z.array(z.object({ metric: z.string(), op: z.enum(['<=', '>=']), value: z.number(), note: z.string() })),
  allowConceptChange: z.boolean(),
});
export type GoalSpec = z.infer<typeof GoalSpec>;

export const AskAnswer = z.object({
  answer: z.string(),
  citations: z.array(z.object({ designId: z.string(), metric: z.string(), value: z.number(), source: z.enum(['simulated', 'measured', 'ai_estimate']) })),
  compare: z.array(z.string()),
});
export type AskAnswer = z.infer<typeof AskAnswer>;

export const AssemblyGuide = z.object({
  title: z.string(),
  steps: z.array(z.object({ title: z.string(), text: z.string(), partIds: z.array(z.string()), tools: z.array(z.string()), caution: z.string().nullable() })),
});
export type AssemblyGuide = z.infer<typeof AssemblyGuide>;

export const DesignReview = z.object({
  winnerId: z.string(),
  ranking: z.array(z.object({ designId: z.string(), rationale: z.string() })),
  review: z.string(),
});
export type DesignReview = z.infer<typeof DesignReview>;

// ---------- Schematic analyzer ----------

export const ComponentType = z.enum([
  'mcu', 'servo', 'dc-motor', 'motor-driver', 'battery', 'regulator', 'switch', 'encoder', 'imu', 'resistor', 'capacitor', 'diode', 'led', 'fuse', 'connector', 'sensor', 'other',
]);

export const SchematicComponent = z.object({
  ref: z.string(),
  type: ComponentType,
  part: z.string(),
  /** Key electrical ratings used by the rule checker (volts, amps, ohms…). */
  ratings: z.record(z.string(), z.number()).default({}),
  pins: z.array(z.string()),
});
export type SchematicComponent = z.infer<typeof SchematicComponent>;

export const Schematic = z.object({
  name: z.string(),
  components: z.array(SchematicComponent),
  nets: z.array(z.object({ name: z.string(), nodes: z.array(z.string()) })),
});
export type Schematic = z.infer<typeof Schematic>;

export const SchematicIssue = z.object({
  id: z.string(),
  severity: z.enum(['error', 'warning', 'info']),
  title: z.string(),
  detail: z.string(),
  refs: z.array(z.string()),
  fix: z.string(),
  source: z.enum(['rule', 'simulated', 'ai_estimate']),
});
export type SchematicIssue = z.infer<typeof SchematicIssue>;

export const SchematicAiReview = z.object({
  summary: z.string(),
  extracted: Schematic.nullable(),
  issues: z.array(SchematicIssue),
});
export type SchematicAiReview = z.infer<typeof SchematicAiReview>;
