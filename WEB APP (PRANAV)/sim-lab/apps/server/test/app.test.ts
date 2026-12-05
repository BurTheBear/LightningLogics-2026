import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { openDb } from '../src/db';

const store = () => openDb(':memory:');

describe('server', () => {
  it('reports status and falls back when Claude is not configured', async () => {
    const app = createApp({ store: store(), probe: async () => ({ ai: false, model: 'm', reason: 'no key' }) });
    expect(await (await app.request('/api/status')).json()).toMatchObject({ ai: false, reason: 'no key' });
    const r = await app.request('/api/ai/goals', { method: 'POST', body: JSON.stringify({ text: 'x' }), headers: { 'content-type': 'application/json' } });
    expect(await r.json()).toMatchObject({ ok: false, origin: 'fallback' });
    expect((await app.request('/api/agent/step', { method: 'POST', body: '{}' })).status).toBe(503);
  });

  it('rejects unknown endpoints and bad JSON', async () => {
    const app = createApp({ store: store(), probe: async () => ({ ai: true, model: 'm' }) });
    expect((await app.request('/api/ai/nope', { method: 'POST', body: '{}' })).status).toBe(404);
    expect((await app.request('/api/ai/goals', { method: 'POST', body: 'not json' })).status).toBe(400);
  });

  it('logs calls and streams deltas then the validated result', async () => {
    const s = store();
    const app = createApp({
      store: s,
      probe: async () => ({ ai: true, model: 'm' }),
      structured: async (_e, _b, onDelta) => {
        onDelta?.('{"answer":"hi');
        onDelta?.('"}');
        return { ok: true, data: { answer: 'hi', citations: [], compare: [] }, origin: 'live', attempts: 1, model: 'm', usage: { input: 10, output: 5 } };
      },
    });
    const r = await app.request('/api/ai/ask?stream=1', { method: 'POST', body: JSON.stringify({ question: 'q' }) });
    const text = await r.text();
    expect(text).toContain('event: delta');
    expect(text).toContain('event: result');
    expect(text).toContain('"ok":true');
    expect(s.recent(5)).toHaveLength(1);
  });

  it('persists projects', async () => {
    const app = createApp({ store: store(), probe: async () => ({ ai: false, model: 'm' }) });
    await app.request('/api/projects/p1', { method: 'PUT', body: JSON.stringify({ designs: [1] }) });
    expect(await (await app.request('/api/projects/p1')).json()).toEqual({ designs: [1] });
  });
});
