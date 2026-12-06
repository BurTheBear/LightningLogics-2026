import { Hono } from 'hono';
import { streamSSE } from 'hono/streaming';
import { ENDPOINTS, type Endpoint, type AgentRole } from '@lab/agents';
import type { AiEnvelope } from '@lab/schema';
import { structured, agentStep, probe, errText, MODEL } from './claude';
import type { Store } from './db';

export interface Deps {
  store: Store;
  structured?: typeof structured;
  agentStep?: typeof agentStep;
  probe?: typeof probe;
}

export function createApp(deps: Deps) {
  const run = deps.structured ?? structured;
  const step = deps.agentStep ?? agentStep;
  const check = deps.probe ?? probe;
  const app = new Hono();

  app.get('/api/status', async (c) => {
    const s = await check(c.req.query('refresh') === '1');
    return c.json({ ai: s.ai, model: s.model, reason: s.reason });
  });

  app.get('/api/log', (c) => c.json(deps.store.recent(Number(c.req.query('n') ?? 50))));

  app.post('/api/ai/:endpoint', async (c) => {
    const endpoint = c.req.param('endpoint') as Endpoint;
    if (!ENDPOINTS.includes(endpoint)) return c.json({ ok: false, error: `Unknown endpoint ${endpoint}`, origin: 'fallback', attempts: 0 } satisfies AiEnvelope<never>, 404);
    let body: Record<string, unknown>;
    try {
      body = (await c.req.json()) as Record<string, unknown>;
    } catch {
      return c.json({ ok: false, error: 'Request body must be JSON.', origin: 'fallback', attempts: 0 } satisfies AiEnvelope<never>, 400);
    }
    const s = await check();
    if (!s.ai) return c.json({ ok: false, error: s.reason ?? 'Claude is not configured on the server.', origin: 'fallback', attempts: 0 } satisfies AiEnvelope<never>);
    const t0 = performance.now();
    const finish = (env: Awaited<ReturnType<typeof structured>>) => {
      deps.store.log({ endpoint, origin: env.origin, ok: env.ok, attempts: env.attempts, model: env.model, ms: performance.now() - t0, usage: env.usage, error: env.error });
      const { usage: _u, ...out } = env;
      return out;
    };
    if (c.req.query('stream') === '1') {
      return streamSSE(c, async (sse) => {
        const env = await run(endpoint, body, (d) => {
          void sse.writeSSE({ event: 'delta', data: JSON.stringify(d) });
        });
        await sse.writeSSE({ event: 'result', data: JSON.stringify(finish(env)) });
      });
    }
    return c.json(finish(await run(endpoint, body)));
  });

  app.post('/api/agent/step', async (c) => {
    const s = await check();
    if (!s.ai) return c.json({ error: s.reason ?? 'Claude is not configured on the server.', origin: 'fallback' }, 503);
    const { role, messages } = (await c.req.json()) as { role: AgentRole; messages: unknown[] };
    if (!['inventor', 'engineer', 'critic'].includes(role) || !Array.isArray(messages)) return c.json({ error: 'role and messages required' }, 400);
    const t0 = performance.now();
    try {
      const r = await step(role, messages as Parameters<typeof agentStep>[1]);
      deps.store.log({ endpoint: `agent:${role}`, origin: 'live', ok: true, attempts: 1, model: r.model, ms: performance.now() - t0, usage: r.usage });
      return c.json(r);
    } catch (e) {
      deps.store.log({ endpoint: `agent:${role}`, origin: 'live', ok: false, attempts: 1, model: MODEL, ms: performance.now() - t0, error: errText(e) });
      return c.json({ error: errText(e) }, 502);
    }
  });

  app.get('/api/projects/:id', (c) => {
    const p = deps.store.loadProject(c.req.param('id'));
    return p ? c.json(p) : c.json({ error: 'not found' }, 404);
  });
  app.put('/api/projects/:id', async (c) => {
    deps.store.saveProject(c.req.param('id'), await c.req.json());
    return c.json({ ok: true });
  });

  return app;
}
