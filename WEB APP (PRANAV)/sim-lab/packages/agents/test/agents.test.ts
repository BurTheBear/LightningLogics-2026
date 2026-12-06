import { describe, expect, it } from 'vitest';
import { runAgent, replayAgent, toCanonical, goalsByRule, buildRequest, ENDPOINTS, type StepFn, type ToolExecutor } from '../src';

const exec: ToolExecutor = async (name, input) => {
  const i = input as Record<string, unknown>;
  if (name === 'propose_design') return { text: `created d-${String(i.name)}`, designId: `d-${String(i.name)}` };
  if (name === 'run_sim') return { text: `range 2.9 m (simulated) for ${String(i.designId)}` };
  return { text: 'ok' };
};

describe('agent loop', () => {
  it('validates tool input, runs tools and stops on finish', async () => {
    let call = 0;
    const step: StepFn = async (_role, messages) => {
      call++;
      if (call === 1) return { stop_reason: 'tool_use', content: [{ type: 'text', text: 'Try a cam.' }, { type: 'tool_use', id: 't1', name: 'propose_design', input: { name: 'cam1', concept: 'cam', params: { armLength: 0.3 }, rationale: 'x' } }] };
      if (call === 2) {
        // previous tool result came back
        const last = messages[messages.length - 1]!;
        expect(Array.isArray(last.content) && (last.content[0] as { tool_use_id: string }).tool_use_id).toBe('t1');
        return { stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 't2', name: 'propose_design', input: { name: 'bad', concept: 'warp-drive', params: {}, rationale: '' } }] };
      }
      if (call === 3) {
        const last = messages[messages.length - 1]!;
        expect((last.content as { is_error?: boolean }[])[0]!.is_error).toBe(true);
        return { stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 't3', name: 'finish', input: { summary: 'done', recommend: ['d-cam1'] } }] };
      }
      throw new Error('too many calls');
    };
    const events: string[] = [];
    const run = await runAgent({ role: 'inventor', task: 'go', step, exec, onEvent: (e) => events.push(e.kind) });
    expect(run.stopped).toBe('finish');
    expect(run.designs).toEqual(['d-cam1']);
    expect(run.recommend).toEqual(['d-cam1']);
    expect(events).toContain('error');
  });

  it('stops on refusal and on max turns', async () => {
    const refuse: StepFn = async () => ({ stop_reason: 'refusal', content: [] });
    expect((await runAgent({ role: 'critic', task: 'x', step: refuse, exec })).stopped).toBe('refusal');
    const loop: StepFn = async () => ({ stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 'a', name: 'run_sim', input: { designId: 'v1' } }] });
    expect((await runAgent({ role: 'critic', task: 'x', step: loop, exec, maxTurns: 3 })).stopped).toBe('max-turns');
  });

  it('replays recorded runs with id remapping', async () => {
    const seen: string[] = [];
    const ex2: ToolExecutor = async (name, input) => {
      const i = input as Record<string, unknown>;
      if (name === 'propose_design') return { text: 'ok', designId: 'live-7' };
      seen.push(String(i.designId));
      return { text: 'ok' };
    };
    const run = await replayAgent({ role: 'inventor', steps: [{ text: 'a', calls: [{ name: 'propose_design', input: { id: 'rec-1', name: 'n', concept: 'cam', params: {}, rationale: 'r' } }, { name: 'run_sim', input: { designId: 'rec-1' } }] }, { text: '', calls: [{ name: 'finish', input: { summary: 's', recommend: ['rec-1'] } }] }] }, ex2);
    expect(seen).toEqual(['live-7']);
    expect(run.recommend).toEqual(['live-7']);
  });
});

describe('structured output conversion', () => {
  it('converts twin bbox objects and schematic ratings lists, and rejects bad data', () => {
    const twin = toCanonical('twin', { concept: 'band-arm', summary: 's', reference: { kind: 'coin', realSizeMm: 24.26, note: '' }, params: [{ key: 'armLength', value: 0.3, confidence: 0.6, reasoning: 'r' }], parts: [{ name: 'arm', kind: 'arm', bbox: { x: 0.1, y: 0.2, w: 0.3, h: 0.1 }, confidence: 0.8 }], assumptions: [] });
    expect(twin.ok && (twin.data as { parts: { bbox: number[] }[] }).parts[0]!.bbox).toEqual([0.1, 0.2, 0.3, 0.1]);
    const sch = toCanonical('schematic', { summary: 's', extracted: { name: 'n', components: [{ ref: 'U1', type: 'mcu', part: 'Nano', ratings: [{ key: 'v', value: 5 }], pins: ['5V'] }], nets: [] }, issues: [{ id: 'a', severity: 'warning', title: 't', detail: 'd', refs: [], fix: 'f' }] });
    expect(sch.ok && (sch.data as { extracted: { components: { ratings: Record<string, number> }[] } }).extracted.components[0]!.ratings).toEqual({ v: 5 });
    expect(sch.ok && (sch.data as { issues: { source: string }[] }).issues[0]!.source).toBe('ai_estimate');
    expect(toCanonical('twin', { concept: 'nope' }).ok).toBe(false);
  });

  it('builds a request for every endpoint', () => {
    for (const e of ENDPOINTS) {
      const r = buildRequest(e, { text: 'land it', question: 'why', images: [], frames: [], design: {}, candidates: [], goals: {} });
      expect(r.system.length).toBeGreaterThan(50);
      expect(r.content.length).toBeGreaterThan(0);
    }
  });
});

describe('rule fallback', () => {
  it('parses goals without AI', () => {
    const g = goalsByRule('Land on the 3 m target, never tip, under 250 g of filament');
    expect(g.objectives.map((o) => o.metric)).toContain('targetError');
    expect(g.constraints.find((c) => c.metric === 'filamentGrams')?.value).toBe(250);
    expect(g.constraints.find((c) => c.metric === 'tipped')).toBeTruthy();
  });
});

describe('recorded example responses', () => {
  it('match the canonical schemas', async () => {
    const { readdirSync, readFileSync } = await import('node:fs');
    const { ENDPOINT_SCHEMAS } = await import('../src');
    const dir = new URL('../../../examples/blanket-launcher/ai-cache/', import.meta.url);
    const files = readdirSync(dir).filter((f) => f.endsWith('.json'));
    expect(files.length).toBeGreaterThan(5);
    for (const f of files) {
      const key = f.replace('.json', '');
      const fx = JSON.parse(readFileSync(new URL(f, dir), 'utf8')) as { response: unknown };
      const schema = (ENDPOINT_SCHEMAS as Record<string, { canonical: { safeParse: (v: unknown) => { success: boolean; error?: unknown } } }>)[key]?.canonical;
      if (!schema) continue; // agents.json is a recorded tool-call script, not an endpoint
      const r = schema.safeParse(fx.response);
      expect(r.success, `${f}: ${JSON.stringify(r.error)}`).toBe(true);
    }
  });
});
