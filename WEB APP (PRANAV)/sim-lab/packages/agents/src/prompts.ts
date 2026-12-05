import { CONCEPTS, PARAMS, METRICS } from '@lab/schema';
import type { Endpoint } from './schemas';

export type Block = { type: 'text'; text: string } | { type: 'image'; source: { type: 'base64'; media_type: 'image/jpeg' | 'image/png' | 'image/webp' | 'image/gif'; data: string } };
export interface ImageIn { data: string; mediaType: string }

export interface BuiltRequest {
  system: string;
  content: Block[];
  effort: 'low' | 'medium' | 'high';
  maxTokens: number;
}

const BASE = `You are part of Iteration Lab, a tool that closes the loop between a physical robot, its simulated digital twin, and the next build.
Rules that always apply:
- All quantities are SI internally (metres, kilograms, seconds, radians, newtons). Say units explicitly.
- Never invent measurements. If something is not visible or not given, say so and lower your confidence.
- Label every number by where it came from: "simulated" (from the physics engine), "measured" (from footage/user), or "ai_estimate" (your inference).
- Be concrete and brief. The reader is a builder at a workbench.`;

const paramTable = () =>
  PARAMS.map((p) => `${p.key} (${p.label}; ${p.unit || 'unitless'}; ${p.min}..${p.max}; concepts: ${p.concepts === 'all' ? 'all' : p.concepts.join(',')})`).join('\n');
const conceptTable = () => Object.entries(CONCEPTS).map(([k, v]) => `${k}: ${v.label} — ${v.blurb}`).join('\n');
const metricTable = () => METRICS.map((m) => `${m.key} (${m.label}, ${m.unit || 'unitless'}, ${m.better === 'none' ? 'neutral' : m.better === 'max' ? 'higher is better' : 'lower is better'})`).join('\n');

const img = (i: ImageIn): Block => ({ type: 'image', source: { type: 'base64', media_type: (['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(i.mediaType) ? i.mediaType : 'image/jpeg') as 'image/jpeg', data: i.data } });
const json = (label: string, v: unknown) => `${label}:\n${JSON.stringify(v, null, 1)}`;

/** Build the system prompt and user content for a structured endpoint from the client's request body. */
export function buildRequest(endpoint: Endpoint, body: Record<string, unknown>): BuiltRequest {
  const b = body as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  switch (endpoint) {
    case 'twin': {
      const content: Block[] = [];
      for (const i of (b.images ?? []) as ImageIn[]) content.push(img(i));
      for (const i of (b.sketches ?? []) as ImageIn[]) content.push(img(i));
      content.push({
        type: 'text',
        text: `Build a digital twin of the launcher robot in these photos${b.sketches?.length ? ' and sketches' : ''}.
${b.notes ? `Builder's notes: ${b.notes}\n` : ''}${b.voice ? `Builder said: "${b.voice}"\n` : ''}
1. Pick the closest mechanism concept:\n${conceptTable()}
2. Look for a scale reference (coin, ruler, card). Use it to convert pixels to metres; if none, say so and reduce confidence on every length.
3. Estimate parameters you can actually see. Only use keys from this table (values in SI):\n${paramTable()}
4. List the visible parts with normalised bounding boxes on the FIRST photo.
5. State every assumption.`,
      });
      return { system: BASE + '\nYou turn photos of a real mechanism into simulation parameters.', content, effort: 'medium', maxTokens: 6000 };
    }
    case 'video-events': {
      const content: Block[] = [];
      for (const f of (b.frames ?? []) as { frame: number; t: number; image: ImageIn }[]) {
        content.push({ type: 'text', text: `frame ${f.frame} · t = ${f.t.toFixed(4)} s` });
        content.push(img(f.image));
      }
      content.push({
        type: 'text',
        text: `These are frames from a real test of the launcher (side view, slow motion; t is physical time).
${json('Tracked marker data (measured)', b.tracked ?? null)}
${json('Simulation events for the same design (simulated)', b.simEvents ?? [])}
Identify the physical events you can see (latch release, arm hitting the stop, wheels lifting, blanket snagging/releasing/landing, tipping). Use the frame numbers given. Cite visual evidence for each.`,
      });
      return { system: BASE + '\nYou read high-speed test footage frame by frame.', content, effort: 'medium', maxTokens: 4000 };
    }
    case 'forensics':
      return {
        system: BASE + '\nYou are a failure analyst. Explain why the real test differed from the goal, grounded only in the evidence supplied.',
        content: [
          {
            type: 'text',
            text: `${json('Design', b.design)}
${json('Simulation of the as-built twin (simulated)', b.sim)}
${json('Measured from footage (measured)', b.measured ?? null)}
${json('Calibration result (fitted to footage)', b.calibration ?? null)}
Find the root cause and contributing causes. Each claim needs a time (s), a frame (use round(t × fps) with fps = ${b.fps ?? 120}), the part id involved (from the design's parts: ${(b.partIds ?? []).join(', ')}), and at least one piece of numeric evidence copied from the data above with its source label. Then give specific, buildable recommendations.`,
          },
        ],
        effort: 'medium',
        maxTokens: 5000,
      };
    case 'calibration':
      return {
        system: BASE + '\nYou explain what a self-calibration fit says about the physical robot.',
        content: [{ type: 'text', text: `${json('Calibration', b)}\nMultipliers are fitted/nominal. Interpret each fitted parameter physically (e.g. band fatigue, a sticky latch, pivot friction), say whether the fit is trustworthy given the error reduction, and suggest next measurements or fixes.` }],
        effort: 'low',
        maxTokens: 2500,
      };
    case 'goals':
      return {
        system: BASE + '\nYou translate a builder\'s goal into objective weights and hard constraints for an optimiser.',
        content: [
          {
            type: 'text',
            text: `Goal: "${b.text}"\nAvailable metrics:\n${metricTable()}\nUse metric keys exactly. Weights are 0..5 (accuracy→targetError, stability→maxTilt, structure→minSafetyFactor, mass→filamentGrams, reliability→pSuccess, range→range, coverage→coverage). Constraint values are SI (filamentGrams in grams). Set allowConceptChange true unless the builder wants to keep the current mechanism.`,
          },
        ],
        effort: 'low',
        maxTokens: 1500,
      };
    case 'summary':
      return {
        system: BASE + '\nYou write the project briefing a builder reads first. Plain, specific, short: a one-line headline, a 3-4 sentence summary, 3-5 highlights with numbers from the data, the 2-3 biggest risks, and 3 concrete next steps. Tag each highlight with where its number comes from.',
        content: [{ type: 'text', text: `${json('Project', b.project)}\n${json('Iterations (metrics simulated)', b.designs)}\n${json('Final printed design', b.finalDesign)}\n${json('Real tests and calibration', b.learning)}\nWrite the briefing.` }],
        effort: 'low',
        maxTokens: 2500,
      };
    case 'ask':
      return {
        system: BASE + '\nAnswer questions about the project: the design history, the final printed design and whatever page the builder is looking at. Be brief (under 120 words). Cite a design id and a metric from the data provided for every numeric claim. If the data cannot answer it, say what simulation would.',
        content: [{ type: 'text', text: `${json('Designs (metrics are simulated unless marked)', b.designs)}\n${b.finalDesign ? json('Final printed design', b.finalDesign) + '\n' : ''}${b.page ? `The builder is on the ${b.page} page.\n` : ''}Selected design: ${b.selectedId}\nQuestion: ${b.question}\nPut design ids worth comparing side by side in "compare".` }],
        effort: 'low',
        maxTokens: 2500,
      };
    case 'assembly':
      return {
        system: BASE + '\nYou write assembly guides for small printed robots. Steps are short, ordered so parts are never trapped, and reference part ids.',
        content: [{ type: 'text', text: `${json('Design', b.design)}\n${json('Parts', b.parts)}\n${json('Bill of materials', b.bom)}\n${b.splitParts ? json('Parts split to fit the print bed', b.splitParts) + '\n' : ''}Write the assembly guide. Mention cautions for stored energy (bands/springs/flywheel) — always assemble and transport uncocked.` }],
        effort: 'low',
        maxTokens: 4000,
      };
    case 'review':
      return {
        system: BASE + '\nYou are the Judge. Rank candidates strictly on the simulated evidence and the builder\'s goals. Physics decides; do not reward claims that the numbers do not support.',
        content: [{ type: 'text', text: `${json('Goals', b.goals)}\n${json('Candidates (all metrics simulated; MC = Monte Carlo with tolerances)', b.candidates)}\nPick a winner and rank every candidate with a one-sentence rationale citing numbers.` }],
        effort: 'medium',
        maxTokens: 3000,
      };
    case 'schematic': {
      const content: Block[] = [];
      if (b.image) content.push(img(b.image as ImageIn));
      content.push({
        type: 'text',
        text: `${b.image ? 'Extract the circuit in this photo/diagram as a netlist, then review it.' : 'Review this netlist.'}
${json('Current netlist (may be what the builder believes is wired)', b.current ?? null)}
${json('Deterministic rule-check findings already reported (do not repeat them)', b.ruleFindings ?? [])}
Netlist conventions: refs like U1, SV1, M1; nodes are "REF.PIN"; ratings keys in SI: v (nominal V), vMax, vMin, iMax/iPeak/iStall/iRun/iIdle (A), capacityAh, cRating, ohms, farads, stallTorque (N·m). For an Arduino Nano, pins are D0..D13, A0..A7, 5V, 3V3, VIN, GND.
Look for issues a rule checker would miss: mislabelled pins, wiring that does not match the photo, missing decoupling, mechanical/electrical interactions (servo stall currents, motor noise, brownouts during launch).`,
      });
      return { system: BASE + '\nYou are an embedded hardware reviewer for hobby robots (Arduino, servos, DC motors, LiPo packs).', content, effort: 'medium', maxTokens: 6000 };
    }
  }
}

// ---------------------------------------------------------------- agent team

export type AgentRole = 'inventor' | 'engineer' | 'critic';

export const ROLE_INFO: Record<AgentRole | 'judge', { label: string; color: string; job: string }> = {
  inventor: { label: 'Inventor', color: '#b78cff', job: 'Proposes structurally different mechanisms.' },
  engineer: { label: 'Engineer', color: '#5cc8ff', job: 'Tunes the promising ones against the physics.' },
  critic: { label: 'Critic', color: '#ff8a5c', job: 'Attacks failure modes with Monte Carlo and stress checks.' },
  judge: { label: 'Judge', color: '#7ee787', job: 'Ranks the survivors on simulated evidence only.' },
};

export function agentSystem(role: AgentRole): string {
  const common = `${BASE}
You work in a team (Inventor → Engineer → Critic → Judge) designing a small wheeled robot that launches a folded 406 × 406 mm fire blanket onto a target. You can only change the world through tools; the physics engine decides what works. Never state a performance number you have not obtained from a tool in this conversation.
Concepts:\n${conceptTable()}
Parameters (SI; values outside bounds are clamped):\n${paramTable()}
Keep each message short: one or two sentences of reasoning before a tool call. When your part is done, call finish with a summary.`;
  if (role === 'inventor')
    return `${common}
Your job: propose ${'THREE'} candidate designs that are structurally different from each other and from the existing iterations (different concept or a meaningfully different energy store / release). Use propose_design, then run_sim on each. Do not tune — that is the Engineer's job.`;
  if (role === 'engineer')
    return `${common}
Your job: take the most promising candidates (by simulated targetError, tipping and safety factor) and tune them. Change a few parameters at a time with propose_design (parentId = the design you are improving), run_sim after each change, and use check_printability before you finish. Aim for targetError < 0.2 m without tipping and minSafetyFactor ≥ 1.5. At most 6 proposals.`;
  return `${common}
Your job: try to break the best candidates. Use run_monte_carlo (manufacturing tolerances, band/spring variation, friction) and get_metrics to find failure modes (tipping, stalls, overstressed parts, low success probability). If a cheap fix exists, propose it with propose_design and verify it with run_sim and run_monte_carlo. Report which candidates survive.`;
}

/** Tool definitions (JSON schema) for the agent team. Inputs are validated client-side with zod before running. */
export const AGENT_TOOLS = [
  {
    name: 'propose_design',
    description: 'Create a new design iteration. Parameters not given inherit from parentId (or the concept defaults). Returns the new design id and the parameters after clamping to bounds.',
    input_schema: {
      type: 'object' as const,
      properties: {
        name: { type: 'string', description: 'Short name, e.g. "Low cam, wide chassis"' },
        concept: { type: 'string', enum: Object.keys(CONCEPTS) },
        parentId: { type: ['string', 'null'], description: 'Design to inherit parameters from' },
        params: { type: 'object', additionalProperties: { type: 'number' }, description: 'Parameter overrides in SI units' },
        rationale: { type: 'string', description: 'Why this change should help (one sentence)' },
      },
      required: ['name', 'concept', 'params', 'rationale'],
    },
  },
  {
    name: 'run_sim',
    description: 'Run the full rigid-body physics simulation of a design and return its key metrics (simulated).',
    input_schema: { type: 'object' as const, properties: { designId: { type: 'string' } }, required: ['designId'] },
  },
  {
    name: 'run_monte_carlo',
    description: 'Run N simulations with manufacturing tolerances and material variation. Returns success probability, tip/stall probability and landing spread (simulated).',
    input_schema: { type: 'object' as const, properties: { designId: { type: 'string' }, n: { type: 'integer', minimum: 20, maximum: 300 } }, required: ['designId'] },
  },
  {
    name: 'check_printability',
    description: 'Check that every printed part fits the printer bed, and report filament mass, print time and cost.',
    input_schema: { type: 'object' as const, properties: { designId: { type: 'string' } }, required: ['designId'] },
  },
  {
    name: 'get_metrics',
    description: 'Get the simulated metrics of existing designs for comparison (runs the simulation if needed).',
    input_schema: { type: 'object' as const, properties: { designIds: { type: 'array', items: { type: 'string' } } }, required: ['designIds'] },
  },
  {
    name: 'finish',
    description: 'End your turn with a summary for the team and the ids of the designs you recommend passing on.',
    input_schema: { type: 'object' as const, properties: { summary: { type: 'string' }, recommend: { type: 'array', items: { type: 'string' } } }, required: ['summary', 'recommend'] },
  },
];
