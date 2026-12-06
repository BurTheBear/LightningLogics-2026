import type { AiEnvelope } from '@lab/schema';
import { useLab } from './store';
import { ENDPOINT_SCHEMAS, type Endpoint } from '@lab/agents';

/** Recorded AI responses for the example project (used offline, in presentation mode, or with no API key). */
const CACHE = import.meta.glob('../../../../examples/blanket-launcher/ai-cache/*.json', { eager: true, import: 'default' }) as Record<string, unknown>;

interface Fixture { match?: string; note?: string; response: unknown }
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/** Latches true once a static host returns 404/HTML for /api so we never spam failing requests. */
let staticApiMissing = false;

function isLocalDevHost(): boolean {
  if (typeof window === 'undefined') return false;
  const h = window.location.hostname;
  return h === 'localhost' || h === '127.0.0.1' || h === '[::1]';
}

function isStaticOrOfflineHost(): boolean {
  if (typeof window === 'undefined') return true;
  const proto = window.location.protocol;
  if (proto === 'pyrosim:' || proto === 'file:' || proto === 'capacitor:' || proto === 'app:') return true;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return true;
  return staticApiMissing;
}

function isJsonResponse(r: Response): boolean {
  const ct = r.headers.get('content-type')?.toLowerCase() ?? '';
  return ct.includes('application/json') || ct.includes('+json');
}

function markStaticIfRemote(r?: Response) {
  if (isLocalDevHost()) return;
  if (!r || r.status === 404 || r.status === 405 || !isJsonResponse(r)) {
    staticApiMissing = true;
  }
}

/**
 * A recorded response for `key`. Fixtures may carry `match`: the request text they answered. A
 * fixture is only used when the request matches, so a recorded answer is never shown for a different question.
 */
export function cached<T>(key: string, match?: string): T | null {
  const hit = Object.entries(CACHE).find(([path]) => path.endsWith(`/${key}.json`));
  if (!hit) return null;
  const f = hit[1] as Fixture;
  if (f.match !== undefined && match !== undefined && norm(f.match) !== norm(match)) return null;
  return f.response as T;
}
export function fixtureMatch(key: string): string | undefined {
  const hit = Object.entries(CACHE).find(([path]) => path.endsWith(`/${key}.json`));
  return hit ? (hit[1] as Fixture).match : undefined;
}

export async function checkAiStatus() {
  if (isStaticOrOfflineHost()) {
    useLab.getState().setAiStatus({ available: false, checked: true });
    return;
  }
  try {
    const r = await fetch('/api/status');
    if (!r.ok || !isJsonResponse(r)) {
      markStaticIfRemote(r);
      useLab.getState().setAiStatus({ available: false, checked: true });
      return;
    }
    const j = (await r.json()) as { ai?: boolean; model?: string };
    useLab.getState().setAiStatus({ available: Boolean(j?.ai), model: j?.model, checked: true });
  } catch {
    useLab.getState().setAiStatus({ available: false, checked: true });
  }
}

/**
 * Call an AI endpoint on the server. The server validates with zod and retries once; on failure it
 * returns ok:false with the raw text. With no server / no key / offline mode the recorded fixture
 * for `cacheKey` is used and labelled origin "cache". Nothing is ever fabricated client-side.
 */
export async function aiCall<T>(endpoint: string, body: unknown, cacheKey?: string, onDelta?: (text: string) => void, match?: string): Promise<AiEnvelope<T>> {
  const st = useLab.getState();
  const fromCache = (why: string): AiEnvelope<T> => {
    const c = cacheKey ? cached<T>(cacheKey, match) : null;
    if (!c) return { ok: false, error: why, origin: 'fallback', attempts: 0 };
    // recorded responses are validated exactly like live ones
    const schema = ENDPOINT_SCHEMAS[endpoint as Endpoint]?.canonical;
    if (schema) {
      const v = schema.safeParse(c);
      if (!v.success) return { ok: false, error: `Recorded response for ${endpoint} failed validation: ${v.error.issues[0]?.message ?? ''}`, origin: 'cache', attempts: 0 };
      return { ok: true, data: v.data as T, origin: 'cache', attempts: 0 };
    }
    return { ok: true, data: c, origin: 'cache', attempts: 0 };
  };
  if (st.offline || isStaticOrOfflineHost()) {
    return fromCache('Offline / static hosting: using recorded example response when available.');
  }
  try {
    const r = await fetch(`/api/ai/${endpoint}${onDelta ? '?stream=1' : ''}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    if (r.status === 404 || r.status === 405 || r.status === 502 || r.status === 503 || r.status === 504) {
      markStaticIfRemote(r);
      return fromCache('AI server is not running.');
    }
    if (onDelta && r.body && r.headers.get('content-type')?.includes('text/event-stream')) {
      const reader = r.body.getReader();
      const dec = new TextDecoder();
      let buf = '';
      let final: AiEnvelope<T> | null = null;
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let i;
        while ((i = buf.indexOf('\n\n')) >= 0) {
          const chunk = buf.slice(0, i);
          buf = buf.slice(i + 2);
          const ev = /^event: (.*)$/m.exec(chunk)?.[1];
          const data = /^data: (.*)$/m.exec(chunk)?.[1] ?? '';
          if (ev === 'delta') onDelta(JSON.parse(data) as string);
          if (ev === 'result') final = JSON.parse(data) as AiEnvelope<T>;
        }
      }
      if (final) return final.ok || !cacheKey ? final : { ...fromCache(final.error ?? 'failed'), error: final.error };
      return fromCache('Stream ended without a result.');
    }
    if (!isJsonResponse(r)) {
      markStaticIfRemote(r);
      return fromCache('Static host (non-JSON response): using recorded example response.');
    }
    const env = (await r.json()) as AiEnvelope<T>;
    if (!env || typeof env !== 'object' || !('ok' in env)) {
      markStaticIfRemote(r);
      return fromCache('Unexpected response from AI endpoint.');
    }
    if (!env.ok && env.origin === 'fallback' && cacheKey) {
      const c = fromCache(env.error ?? 'AI unavailable');
      return c.ok ? c : env;
    }
    return env;
  } catch (e) {
    return fromCache(`AI server unreachable (${e instanceof Error ? e.message : String(e)}).`);
  }
}

/** Relay one agent turn through the server (tools run here in the browser). */
export async function agentStepCall(role: string, messages: unknown[]) {
  if (isStaticOrOfflineHost()) {
    throw new Error('AI agent backend is unavailable in static/offline mode.');
  }
  const r = await fetch('/api/agent/step', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ role, messages }) });
  if (!isJsonResponse(r)) {
    markStaticIfRemote(r);
    throw new Error(`AI agent backend unavailable (HTTP ${r.status}).`);
  }
  const j = (await r.json().catch(() => ({ error: `HTTP ${r.status}` }))) as { content?: unknown[]; stop_reason?: string; model?: string; error?: string };
  if (!r.ok || j.error) throw new Error(j.error ?? `HTTP ${r.status}`);
  return j as { content: never[]; stop_reason: string; model: string };
}

export async function fileToImage(file: Blob, maxDim = 1568): Promise<{ data: string; mediaType: string; url: string }> {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, maxDim / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * k);
  c.height = Math.round(bmp.height * k);
  c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height);
  const url = c.toDataURL('image/jpeg', 0.86);
  return { data: url.split(',')[1]!, mediaType: 'image/jpeg', url };
}
