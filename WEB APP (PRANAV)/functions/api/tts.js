/**
 * Cloudflare Pages Function: /api/tts
 * Turns Pyro's chat answers into natural speech with ElevenLabs.
 * The API key stays here on Cloudflare; the browser never sees it.
 *
 * Secret (set once): npm run voice:setup
 *   (or: npx wrangler pages secret put ELEVENLABS_API_KEY --project-name pyrobot)
 * Optional: ELEVENLABS_MODEL (default eleven_v3: the most human-sounding model;
 *   it reads the mood of the sentence, breathes and pauses like a person).
 *   If v3 ever fails we retry once with eleven_multilingual_v2 so Pyro never goes quiet.
 *
 *   GET  /api/tts                                  -> { ok, configured, voices, model }
 *   POST /api/tts { text, lang, voice, speed, tone } -> audio/mpeg
 *   tone (optional): "calm" | "serious" | "friendly" — a v3 delivery hint, never spoken
 *
 * Guard rails so nobody can burn our credits: only our own sites may call it
 * (CORS + Origin check), at most 900 characters per request, and only the
 * voices listed below.
 */

// Ready-made ElevenLabs voices. Each one speaks English and Spanish.
const VOICES = {
  sarah: "EXAVITQu4vr4xnSDxMaL", // warm, clear (default)
  jessica: "cgSgspJ2msm6clMCkdW9", // bright, friendly
  brian: "nPczCjzI2devNBz1zQrb", // deep, calm
  charlie: "IKne3meq5aSn9XLyUdCD", // easygoing
};
const DEFAULT_VOICE = "sarah";
const MAX_CHARS = 900;
const DEFAULT_MODEL = "eleven_v3";
const BACKUP_MODEL = "eleven_multilingual_v2";
const TONES = new Set(["calm", "serious", "friendly"]);

// v3 understands [audio tags] as directions; older models would read them out loud.
const isV3 = (model) => model.startsWith("eleven_v3");
const stripTags = (text) => text.replace(/\[[a-z ]{2,24}\]\s*/gi, "").trim();

function speechBody(model, text, lang, speed, tone) {
  if (isV3(model)) {
    return {
      text: tone ? `[${tone}] ${text}` : text,
      model_id: model,
      language_code: lang,
      // v3 "Natural" stability: close to a real recording, still expressive.
      voice_settings: { stability: 0.5, similarity_boost: 0.8, use_speaker_boost: true, speed },
    };
  }
  return {
    text: stripTags(text),
    model_id: model,
    language_code: lang,
    voice_settings: { stability: 0.4, similarity_boost: 0.8, style: 0.3, use_speaker_boost: true, speed },
  };
}

function elevenRequest(env, voiceId, body) {
  return fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voiceId}?output_format=mp3_44100_128`, {
    method: "POST",
    headers: { "xi-api-key": env.ELEVENLABS_API_KEY, "content-type": "application/json", accept: "audio/mpeg" },
    body: JSON.stringify(body),
  });
}

const ALLOWED_ORIGINS = [
  /^https:\/\/pyrobot-six\.vercel\.app$/,
  /^https:\/\/pyrobot[a-z0-9-]*\.vercel\.app$/,
  /^https:\/\/([a-z0-9-]+\.)?pyrobot\.pages\.dev$/,
  /^http:\/\/localhost(:\d+)?$/,
  /^http:\/\/127\.0\.0\.1(:\d+)?$/,
];

function allowedOrigin(request) {
  const origin = request.headers.get("origin");
  if (!origin) return null;
  return ALLOWED_ORIGINS.some((re) => re.test(origin)) ? origin : null;
}

function cors(origin) {
  return origin
    ? {
        "access-control-allow-origin": origin,
        "access-control-allow-methods": "GET, POST, OPTIONS",
        "access-control-allow-headers": "content-type",
        "access-control-max-age": "86400",
        vary: "origin",
      }
    : { vary: "origin" };
}

const json = (status, body, origin) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...cors(origin) },
  });

export function onRequestOptions({ request }) {
  return new Response(null, { status: 204, headers: cors(allowedOrigin(request)) });
}

export function onRequestGet({ request, env }) {
  return json(
    200,
    { ok: true, configured: Boolean(env.ELEVENLABS_API_KEY), voices: Object.keys(VOICES), model: env.ELEVENLABS_MODEL || DEFAULT_MODEL },
    allowedOrigin(request),
  );
}

export async function onRequestPost({ request, env }) {
  const origin = allowedOrigin(request);
  // Same-site calls from pyrobot.pages.dev may come without Origin on some browsers;
  // anything that sends a foreign Origin is refused.
  if (request.headers.get("origin") && !origin) return json(403, { ok: false, error: "origin not allowed" }, null);
  if (!env.ELEVENLABS_API_KEY) return json(503, { ok: false, error: "ElevenLabs key is not set on Cloudflare yet" }, origin);

  let body;
  try {
    body = await request.json();
  } catch {
    return json(400, { ok: false, error: "body must be JSON" }, origin);
  }
  const text = typeof body?.text === "string" ? body.text.trim() : "";
  if (!text) return json(400, { ok: false, error: "text is empty" }, origin);
  if (text.length > MAX_CHARS) return json(413, { ok: false, error: `text is over ${MAX_CHARS} characters` }, origin);

  const lang = String(body.lang || "en").toLowerCase().startsWith("es") ? "es" : "en";
  const voiceId = VOICES[body.voice] || VOICES[DEFAULT_VOICE];
  const speed = Math.min(1.2, Math.max(0.7, Number(body.speed) || 1));

  const tone = TONES.has(body.tone) ? body.tone : null;
  const model = env.ELEVENLABS_MODEL || DEFAULT_MODEL;

  let el = await elevenRequest(env, voiceId, speechBody(model, text, lang, speed, tone));
  // Key/quota problems won't fix themselves; anything else gets one retry on the backup model.
  if (!el.ok && el.status !== 401 && el.status !== 402 && model !== BACKUP_MODEL) {
    el = await elevenRequest(env, voiceId, speechBody(BACKUP_MODEL, text, lang, speed, tone));
  }
  if (!el.ok) {
    const detail = await el.text().catch(() => "");
    return json(502, { ok: false, error: `ElevenLabs said ${el.status}`, detail: detail.slice(0, 300) }, origin);
  }
  return new Response(el.body, {
    status: 200,
    headers: { "content-type": "audio/mpeg", "cache-control": "private, max-age=3600", ...cors(origin) },
  });
}
