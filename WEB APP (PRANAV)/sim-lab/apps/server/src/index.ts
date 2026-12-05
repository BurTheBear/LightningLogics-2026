import { serve } from '@hono/node-server';
import { createApp } from './app';
import { openDb, DB_PATH } from './db';
import { probe } from './claude';

const port = Number(process.env.PORT ?? 8787);
const app = createApp({ store: openDb() });

serve({ fetch: app.fetch, port }, async () => {
  const s = await probe();
  console.log(`Iteration Lab server on http://localhost:${port} · db ${DB_PATH}`);
  console.log(s.ai ? `Claude: connected (${s.model})` : `Claude: not available — ${s.reason ?? 'no credentials'}. AI features will use recorded responses. Run \`ant auth login\` or set ANTHROPIC_API_KEY, then restart.`);
});
