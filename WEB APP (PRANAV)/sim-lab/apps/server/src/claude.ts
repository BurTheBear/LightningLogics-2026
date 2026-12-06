import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import type { AiEnvelope } from '@lab/schema';
import { buildRequest, toCanonical, ENDPOINT_SCHEMAS, agentSystem, AGENT_TOOLS, type Endpoint, type AgentRole } from '@lab/agents';

export const MODEL = process.env.LAB_MODEL ?? 'claude-opus-5-5';
const FALLBACK_BETA = 'server-side-fallback-2026-07-01';

let client: Anthropic | null = null;
/** Credentials are resolved by the SDK: ANTHROPIC_API_KEY / ANTHROPIC_AUTH_TOKEN or an `ant auth login` profile. Never hard-coded. */
export function getClient() {
  if (!client) client = new Anthropic({ maxRetries: 2, timeout: 180_000 });
  return client;
}

let useFallbacks = process.env.LAB_FALLBACKS !== '0';
/** Server-side fallbacks: if the primary model is overloaded the API serves the request from a fallback model. */
function extra(): { betas?: Anthropic.Beta.AnthropicBeta[]; fallbacks?: 'default' } {
  return useFallbacks ? { betas: [FALLBACK_BETA], fallbacks: 'default' } : {};
}

export interface Status { ai: boolean; model: string; reason?: string }
let status: Status | null = null;
export async function probe(force = false): Promise<Status> {
  if (status && !force) return status;
  try {
    await getClient().models.list({ limit: 1 });
    status = { ai: true, model: MODEL };
  } catch (e) {
    status = { ai: false, model: MODEL, reason: errText(e) };
  }
  return status;
}

export function errText(e: unknown): string {
  if (e instanceof Anthropic.AuthenticationError) return 'Authentication failed — run `ant auth login` or set ANTHROPIC_API_KEY.';
  if (e instanceof Anthropic.PermissionDeniedError) return 'This API key cannot use the requested model.';
  if (e instanceof Anthropic.RateLimitError) return 'Rate limited by the Claude API — try again shortly.';
  if (e instanceof Anthropic.APIConnectionError) return 'Could not reach the Claude API (network).';
  if (e instanceof Anthropic.APIError) return `Claude API error ${e.status ?? ''}: ${e.message}`;
  const m = e instanceof Error ? e.message : String(e);
  return /auth|api key|credential/i.test(m) ? 'No Claude credentials on the server — run `ant auth login` or set ANTHROPIC_API_KEY.' : m;
}
const isCredentialError = (e: unknown) => e instanceof Anthropic.AuthenticationError || (!(e instanceof Anthropic.APIError) && /auth|api key|credential/i.test(e instanceof Error ? e.message : String(e)));

/** Call with fallbacks; if the account does not accept the fallback beta, drop it once and remember. */
async function withFallbackGuard<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    if (useFallbacks && e instanceof Anthropic.BadRequestError && /fallback|beta/i.test(e.message)) {
      useFallbacks = false;
      return fn();
    }
    throw e;
  }
}

type Msg = Anthropic.Beta.Messages.BetaMessageParam;

/**
 * Structured call: Claude answers in JSON constrained by the endpoint's zod schema. The result is
 * validated (AI shape → canonical shape). On a validation failure the error is fed back and the call
 * retried once; if it still fails the raw text is returned with ok:false — never silently dropped.
 */
export async function structured(endpoint: Endpoint, body: Record<string, unknown>, onDelta?: (text: string) => void): Promise<AiEnvelope<unknown> & { usage?: { input: number; output: number } }> {
  const req = buildRequest(endpoint, body);
  const format = betaZodOutputFormat(ENDPOINT_SCHEMAS[endpoint].ai);
  const messages: Msg[] = [{ role: 'user', content: req.content as Anthropic.Beta.Messages.BetaContentBlockParam[] }];
  let maxTokens = req.maxTokens;
  let raw = '';
  let lastError = '';
  let model = MODEL;
  const usage = { input: 0, output: 0 };
  for (let attempt = 1; attempt <= 2; attempt++) {
    let msg: Anthropic.Beta.Messages.BetaMessage;
    try {
      const params = {
        model: MODEL,
        max_tokens: maxTokens,
        system: req.system,
        messages,
        thinking: { type: 'adaptive' as const },
        output_config: { effort: req.effort, format },
        ...extra(),
      };
      msg = await withFallbackGuard(async () => {
        if (onDelta && attempt === 1) {
          const stream = getClient().beta.messages.stream({ ...params, ...extra() });
          stream.on('text', (d) => onDelta(d));
          return stream.finalMessage();
        }
        return getClient().beta.messages.create({ ...params, ...extra(), stream: false });
      });
    } catch (e) {
      return { ok: false, error: errText(e), origin: isCredentialError(e) ? 'fallback' : 'live', attempts: attempt, raw: raw || undefined, model };
    }
    model = msg.model;
    usage.input += msg.usage.input_tokens;
    usage.output += msg.usage.output_tokens;
    if (msg.stop_reason === 'refusal') return { ok: false, error: 'Claude declined to answer this request.', origin: 'live', attempts: attempt, model, usage };
    raw = msg.content.filter((b): b is Anthropic.Beta.Messages.BetaTextBlock => b.type === 'text').map((b) => b.text).join('');
    if (msg.stop_reason === 'max_tokens') {
      lastError = `Response was cut off at ${maxTokens} tokens.`;
      maxTokens = Math.round(maxTokens * 1.8);
      continue;
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      lastError = 'Response was not valid JSON.';
      messages.push({ role: 'assistant', content: msg.content as Anthropic.Beta.Messages.BetaContentBlockParam[] }, { role: 'user', content: `${lastError} Reply again with only the corrected JSON.` });
      continue;
    }
    const c = toCanonical(endpoint, parsed);
    if (c.ok) return { ok: true, data: c.data, origin: 'live', attempts: attempt, model, usage };
    lastError = `Schema validation failed: ${c.error}`;
    messages.push({ role: 'assistant', content: msg.content as Anthropic.Beta.Messages.BetaContentBlockParam[] }, { role: 'user', content: `${lastError}. Reply again with the corrected JSON.` });
  }
  return { ok: false, error: lastError, origin: 'live', attempts: 2, raw, model, usage };
}

/** One turn of an agent's tool loop. The tools run in the browser; this only relays the model's turn. */
export async function agentStep(role: AgentRole, messages: Msg[]) {
  const msg = await withFallbackGuard(() =>
    getClient().beta.messages.create({
      model: MODEL,
      max_tokens: 6000,
      system: agentSystem(role),
      tools: AGENT_TOOLS as unknown as Anthropic.Beta.Messages.BetaTool[],
      tool_choice: { type: 'auto' },
      messages,
      thinking: { type: 'adaptive' },
      output_config: { effort: 'medium' },
      ...extra(),
      stream: false,
    }),
  );
  return { content: msg.content, stop_reason: msg.stop_reason, model: msg.model, usage: { input: msg.usage.input_tokens, output: msg.usage.output_tokens } };
}
