import { z } from 'zod';
import {
  ConceptType,
  TwinInference,
  VideoEvents,
  VideoEventKind,
  Forensics,
  CalibrationExplanation,
  GoalSpec,
  AskAnswer,
  AssemblyGuide,
  DesignReview,
  SchematicAiReview,
  ComponentType,
} from '@lab/schema';

/**
 * Schemas sent to Claude as structured-output formats. Structured outputs reject open records and
 * tuples, so a few shapes differ from the canonical app schemas (ratings as key/value lists, bbox as
 * an object). Every response is converted and then re-validated against the canonical schema.
 */

const Conf = z.number().describe('confidence 0..1');
const SourceE = z.enum(['simulated', 'measured', 'ai_estimate']);

export const TwinAI = z.object({
  concept: ConceptType,
  summary: z.string(),
  reference: z.object({ kind: z.enum(['coin', 'ruler', 'card', 'none']), realSizeMm: z.number().nullable(), note: z.string() }),
  params: z.array(z.object({ key: z.string(), value: z.number().describe('SI units: metres, kilograms, radians, N/m'), confidence: Conf, reasoning: z.string() })),
  parts: z.array(
    z.object({
      name: z.string(),
      kind: z.enum(['arm', 'chassis', 'wheel', 'band', 'spring', 'servo', 'motor', 'hook', 'tray', 'latch', 'battery', 'controller', 'flywheel', 'cam', 'counterweight', 'piston', 'other']),
      bbox: z.object({ x: z.number(), y: z.number(), w: z.number(), h: z.number() }).nullable().describe('normalised 0..1 box on the first photo'),
      confidence: Conf,
    }),
  ),
  assumptions: z.array(z.string()),
});

export const VideoEventsAI = z.object({
  events: z.array(z.object({ frame: z.number().int(), t: z.number(), kind: VideoEventKind, label: z.string(), confidence: Conf, evidence: z.string() })),
  notes: z.string(),
});

const EvidenceAI = z.object({ quantity: z.string(), value: z.number(), unit: z.string(), source: SourceE });
const ClaimAI = z.object({ title: z.string(), statement: z.string(), t: z.number(), frame: z.number().int(), partId: z.string(), evidence: z.array(EvidenceAI), confidence: Conf });
export const ForensicsAI = z.object({ rootCause: ClaimAI, contributing: z.array(ClaimAI), recommendations: z.array(z.string()) });

export const SchematicAI = z.object({
  name: z.string(),
  components: z.array(z.object({ ref: z.string(), type: ComponentType, part: z.string(), ratings: z.array(z.object({ key: z.string(), value: z.number() })), pins: z.array(z.string()) })),
  nets: z.array(z.object({ name: z.string(), nodes: z.array(z.string()) })),
});
export const SchematicReviewAI = z.object({
  summary: z.string(),
  extracted: SchematicAI.nullable(),
  issues: z.array(z.object({ id: z.string(), severity: z.enum(['error', 'warning', 'info']), title: z.string(), detail: z.string(), refs: z.array(z.string()), fix: z.string() })),
});

export const ProjectSummary = z.object({
  headline: z.string(),
  summary: z.string(),
  highlights: z.array(z.object({ title: z.string(), detail: z.string(), source: z.enum(['simulated', 'measured', 'ai_estimate', 'design']) })),
  risks: z.array(z.object({ title: z.string(), detail: z.string() })),
  nextSteps: z.array(z.string()),
});
export type ProjectSummary = z.infer<typeof ProjectSummary>;

export const ENDPOINT_SCHEMAS = {
  summary: { ai: ProjectSummary, canonical: ProjectSummary },
  twin: { ai: TwinAI, canonical: TwinInference },
  'video-events': { ai: VideoEventsAI, canonical: VideoEvents },
  forensics: { ai: ForensicsAI, canonical: Forensics },
  calibration: { ai: CalibrationExplanation, canonical: CalibrationExplanation },
  goals: { ai: GoalSpec, canonical: GoalSpec },
  ask: { ai: AskAnswer, canonical: AskAnswer },
  assembly: { ai: AssemblyGuide, canonical: AssemblyGuide },
  review: { ai: DesignReview, canonical: DesignReview },
  schematic: { ai: SchematicReviewAI, canonical: SchematicAiReview },
} as const;
export type Endpoint = keyof typeof ENDPOINT_SCHEMAS;
export const ENDPOINTS = Object.keys(ENDPOINT_SCHEMAS) as Endpoint[];

/** Convert an AI-shaped response into the canonical shape (then validate it). */
export function toCanonical(endpoint: Endpoint, data: unknown): { ok: true; data: unknown } | { ok: false; error: string } {
  const fmt = (e: z.ZodError) => e.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
  const pre = ENDPOINT_SCHEMAS[endpoint].ai.safeParse(data);
  if (!pre.success) return { ok: false, error: fmt(pre.error) };
  let v: unknown = pre.data;
  if (endpoint === 'twin') {
    const d = data as z.infer<typeof TwinAI>;
    v = { ...d, parts: d.parts.map((p) => ({ ...p, bbox: p.bbox ? [p.bbox.x, p.bbox.y, p.bbox.w, p.bbox.h] : null })) };
  } else if (endpoint === 'schematic') {
    const d = data as z.infer<typeof SchematicReviewAI>;
    v = {
      summary: d.summary,
      extracted: d.extracted ? { ...d.extracted, components: d.extracted.components.map((c) => ({ ...c, ratings: Object.fromEntries(c.ratings.map((r) => [r.key, r.value])) })) } : null,
      issues: d.issues.map((i) => ({ ...i, source: 'ai_estimate' as const })),
    };
  }
  const r = ENDPOINT_SCHEMAS[endpoint].canonical.safeParse(v);
  return r.success ? { ok: true, data: r.data } : { ok: false, error: r.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ') };
}
