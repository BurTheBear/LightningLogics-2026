import { z } from 'zod';
import { ConceptType } from '@lab/schema';
import type { AgentRole } from './prompts';

/** Zod validators for tool inputs: tool input is never trusted until it parses. */
export const ToolInputs = {
  propose_design: z.object({
    name: z.string().min(1),
    concept: ConceptType,
    parentId: z.string().nullable().optional(),
    params: z.record(z.string(), z.number().finite()),
    rationale: z.string(),
    /** replay only: the id the recorded run used */
    id: z.string().optional(),
  }),
  run_sim: z.object({ designId: z.string() }),
  run_monte_carlo: z.object({ designId: z.string(), n: z.number().int().min(20).max(300).optional() }),
  check_printability: z.object({ designId: z.string() }),
  get_metrics: z.object({ designIds: z.array(z.string()).min(1).max(8) }),
  finish: z.object({ summary: z.string(), recommend: z.array(z.string()) }),
} as const;
export type ToolName = keyof typeof ToolInputs;

export interface ToolOutcome {
  text: string;
  isError?: boolean;
  /** set by propose_design */
  designId?: string;
}
export type ToolExecutor = (name: Exclude<ToolName, 'finish'>, input: unknown) => Promise<ToolOutcome>;

export type ContentBlock =
  | { type: 'text'; text: string }
  | { type: 'thinking'; thinking: string; signature?: string }
  | { type: 'redacted_thinking'; data: string }
  | { type: 'tool_use'; id: string; name: string; input: unknown }
  | { type: string; [k: string]: unknown };
export interface ApiMessage {
  role: 'user' | 'assistant';
  content: string | ContentBlock[] | { type: 'tool_result'; tool_use_id: string; content: string; is_error?: boolean }[];
}
export interface StepResult {
  content: ContentBlock[];
  stop_reason: string | null;
  model?: string;
}
export type StepFn = (role: AgentRole, messages: ApiMessage[]) => Promise<StepResult>;

export interface AgentEvent {
  role: AgentRole;
  kind: 'thought' | 'tool' | 'result' | 'finish' | 'error';
  text: string;
  tool?: string;
  input?: unknown;
  designId?: string;
  parentId?: string | null;
  isError?: boolean;
}

export interface AgentRun {
  role: AgentRole;
  summary: string;
  recommend: string[];
  designs: string[];
  turns: number;
  stopped: 'finish' | 'max-turns' | 'end-turn' | 'refusal' | 'error' | 'cancelled';
}

/**
 * Client-side tool loop. The model only proposes; every tool call is validated with zod and executed
 * locally (simulations run in the browser's physics workers). Results go back as tool_result blocks.
 */
export async function runAgent(opts: { role: AgentRole; task: string; step: StepFn; exec: ToolExecutor; onEvent?: (e: AgentEvent) => void; maxTurns?: number; signal?: { cancelled: boolean } }): Promise<AgentRun> {
  const { role, step, exec } = opts;
  const emit = opts.onEvent ?? (() => {});
  const messages: ApiMessage[] = [{ role: 'user', content: opts.task }];
  const designs: string[] = [];
  const max = opts.maxTurns ?? 12;
  for (let turn = 1; turn <= max; turn++) {
    if (opts.signal?.cancelled) return { role, summary: 'Stopped by user.', recommend: [], designs, turns: turn - 1, stopped: 'cancelled' };
    let res: StepResult;
    try {
      res = await step(role, messages);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      emit({ role, kind: 'error', text: msg });
      return { role, summary: msg, recommend: [], designs, turns: turn, stopped: 'error' };
    }
    if (res.stop_reason === 'refusal') {
      emit({ role, kind: 'error', text: 'The model declined this request.' });
      return { role, summary: 'Refused.', recommend: [], designs, turns: turn, stopped: 'refusal' };
    }
    messages.push({ role: 'assistant', content: res.content });
    for (const b of res.content) if (b.type === 'text' && (b as { text: string }).text.trim()) emit({ role, kind: 'thought', text: (b as { text: string }).text.trim() });
    const calls = res.content.filter((b): b is { type: 'tool_use'; id: string; name: string; input: unknown } => b.type === 'tool_use');
    if (calls.length === 0) {
      return { role, summary: res.content.filter((b) => b.type === 'text').map((b) => (b as { text: string }).text).join('\n') || 'No summary.', recommend: designs.slice(-2), designs, turns: turn, stopped: 'end-turn' };
    }
    const results: { type: 'tool_result'; tool_use_id: string; content: string; is_error?: boolean }[] = [];
    let finished: { summary: string; recommend: string[] } | null = null;
    for (const c of calls) {
      const out = await runTool(role, c.name, c.input, exec, emit);
      if (out.finish) finished = out.finish;
      if (out.designId) designs.push(out.designId);
      results.push({ type: 'tool_result', tool_use_id: c.id, content: out.text, ...(out.isError ? { is_error: true } : {}) });
    }
    messages.push({ role: 'user', content: results });
    if (finished) return { role, ...finished, designs, turns: turn, stopped: 'finish' };
  }
  return { role, summary: `Stopped after ${max} turns.`, recommend: designs.slice(-2), designs, turns: max, stopped: 'max-turns' };
}

async function runTool(role: AgentRole, name: string, input: unknown, exec: ToolExecutor, emit: (e: AgentEvent) => void): Promise<ToolOutcome & { finish?: { summary: string; recommend: string[] } }> {
  if (!(name in ToolInputs)) {
    emit({ role, kind: 'error', text: `Unknown tool ${name}` });
    return { text: `Unknown tool "${name}".`, isError: true };
  }
  const parsed = ToolInputs[name as ToolName].safeParse(input);
  if (!parsed.success) {
    const text = `Invalid input for ${name}: ${parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`;
    emit({ role, kind: 'error', text, tool: name, input });
    return { text, isError: true };
  }
  if (name === 'finish') {
    const f = parsed.data as z.infer<typeof ToolInputs.finish>;
    emit({ role, kind: 'finish', text: f.summary, tool: name, input: f });
    return { text: 'ok', finish: f };
  }
  emit({ role, kind: 'tool', text: describeCall(name, parsed.data), tool: name, input: parsed.data, parentId: (parsed.data as { parentId?: string | null }).parentId ?? null });
  try {
    const out = await exec(name as Exclude<ToolName, 'finish'>, parsed.data);
    emit({ role, kind: 'result', text: out.text, tool: name, designId: out.designId, isError: out.isError, parentId: (parsed.data as { parentId?: string | null }).parentId ?? null });
    return out;
  } catch (e) {
    const text = `${name} failed: ${e instanceof Error ? e.message : String(e)}`;
    emit({ role, kind: 'error', text, tool: name });
    return { text, isError: true };
  }
}

function describeCall(name: string, input: unknown): string {
  const i = input as Record<string, unknown>;
  if (name === 'propose_design') return `propose ${String(i.concept)} "${String(i.name)}"${i.parentId ? ` from ${String(i.parentId)}` : ''}`;
  if (name === 'run_sim') return `simulate ${String(i.designId)}`;
  if (name === 'run_monte_carlo') return `Monte Carlo ×${String(i.n ?? 100)} on ${String(i.designId)}`;
  if (name === 'check_printability') return `printability of ${String(i.designId)}`;
  if (name === 'get_metrics') return `metrics for ${(i.designIds as string[]).join(', ')}`;
  return name;
}

// ---------------------------------------------------------------- recorded runs (offline demo)

export interface RecordedAgent {
  role: AgentRole;
  steps: { text: string; calls: { name: ToolName; input: Record<string, unknown> }[] }[];
}

/**
 * Replay a recorded agent conversation: the proposals are the recorded AI output (labelled cache),
 * but every simulation is executed live, so the numbers on screen are always real physics.
 * Recorded design ids are remapped to the ids created in this session.
 */
export async function replayAgent(rec: RecordedAgent, exec: ToolExecutor, onEvent?: (e: AgentEvent) => void, delayMs = 0, signal?: { cancelled: boolean }): Promise<AgentRun> {
  const emit = onEvent ?? (() => {});
  const idMap = new Map<string, string>();
  const designs: string[] = [];
  const mapId = (s: unknown) => (typeof s === 'string' ? idMap.get(s) ?? s : s);
  let turns = 0;
  for (const st of rec.steps) {
    if (signal?.cancelled) return { role: rec.role, summary: 'Stopped by user.', recommend: [], designs, turns, stopped: 'cancelled' };
    turns++;
    if (st.text) emit({ role: rec.role, kind: 'thought', text: st.text });
    if (delayMs) await new Promise((r) => setTimeout(r, delayMs));
    for (const c of st.calls) {
      const input: Record<string, unknown> = { ...c.input };
      if ('designId' in input) input.designId = mapId(input.designId);
      if ('parentId' in input) input.parentId = mapId(input.parentId);
      if ('designIds' in input) input.designIds = (input.designIds as string[]).map((x) => mapId(x));
      if ('recommend' in input) input.recommend = (input.recommend as string[]).map((x) => mapId(x));
      const out = await runTool(rec.role, c.name, input, exec, emit);
      if (out.designId && typeof c.input.id === 'string') idMap.set(c.input.id, out.designId);
      if (out.designId) designs.push(out.designId);
      if (out.finish) return { role: rec.role, ...out.finish, designs, turns, stopped: 'finish' };
    }
  }
  return { role: rec.role, summary: 'Recorded run ended.', recommend: designs.slice(-2), designs, turns, stopped: 'end-turn' };
}
