/**
 * Fire type guess — INFORMATION ONLY.
 *
 * When the rover reports a fire, look at a few recent camera frames with a small local
 * zero-shot image model (SigLIP by default) and guess what kind of fire it is:
 * grease, oven_microwave, electrical, combustible, or unknown.
 *
 * Safety rules (do not break these):
 *   - The result NEVER triggers, enables, gates or blocks the blanket arm, drive, stop or e-stop.
 *   - Everything here is async, has timeouts, catches every error (error = "unknown"),
 *     and runs at most ONE classification at a time.
 *   - The model runs in a worker thread so the relay / dead-man logic never waits on it.
 *
 * See FIRE-TYPE.md for how it works and its limits.
 */
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Worker } from "node:worker_threads";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export const DEFAULT_MODEL = "Xenova/siglip-base-patch16-224";
export const HYPOTHESIS_TEMPLATE = "a photo of {}";
export const MODEL_CACHE_DIR = path.resolve(__dirname, "..", ".cache", "fire-type-models");
export const NOTE = "AI guess, not verified";
export const FIRE_TYPES = ["grease", "oven_microwave", "electrical", "combustible"];

/** A frame counts for a class only if it beats the runner-up class by this much (tune me). */
export const MARGIN = 0.05;
/** Wins needed out of the frames for a final answer (3 of 5). */
export const MIN_VOTES = 3;
const RING_SIZE = 10;

/** Phrases per class. A class's score is the AVERAGE of its phrase scores. */
export const CLASS_PHRASES = {
  grease: [
    "a frying pan on fire on a stove",
    "flames rising from a pot of cooking oil",
    "a grease fire on a kitchen stovetop",
  ],
  oven_microwave: [
    "flames inside an oven",
    "a fire inside a microwave oven",
    "fire behind the glass door of an oven",
  ],
  electrical: [
    "a burning electrical outlet",
    "a power cord on fire",
    "sparks and flames from a toaster plug",
  ],
  combustible: [
    "a burning paper towel in a kitchen",
    "a dish towel on fire",
    "burning cardboard box in a kitchen",
  ],
  no_fire: [
    "a normal kitchen with no fire",
    "steam rising from a pot",
    "a red glowing stove burner",
    "a lit candle on a table",
  ],
};

export const ALL_PHRASES = Object.values(CLASS_PHRASES).flat();

/** Read settings from env vars (with safe defaults). */
export function fireTypeConfigFromEnv(env = process.env) {
  const num = (v, d) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : d);
  return {
    enabled: !/^(0|false|no|off)$/i.test(String(env.FIRE_TYPE_ENABLED ?? "true").trim()),
    model: (env.FIRE_TYPE_MODEL || "").trim() || DEFAULT_MODEL,
    cooldownMs: num(env.FIRE_TYPE_COOLDOWN_MS, 30000),
    framesWanted: Math.min(15, Math.round(num(env.FIRE_TYPE_FRAMES, 5))),
  };
}

/**
 * Turn raw model output for ONE frame into a label.
 * @param {Array<{label:string, score:number}> | Record<string, number>} raw phrase -> score
 * @returns {{ label: string, classScores: Record<string, number> }}
 *   label is a fire class, or "unknown" (no clear winner, or no_fire wins).
 *
 * SigLIP scores are independent yes/no scores, not probabilities that add to 1,
 * so we compare classes against each other with a margin instead of a threshold.
 */
export function scoreFrame(raw, margin = MARGIN) {
  const byPhrase = new Map();
  if (Array.isArray(raw)) {
    for (const r of raw) {
      if (r && typeof r.label === "string" && Number.isFinite(r.score)) byPhrase.set(r.label, r.score);
    }
  } else if (raw && typeof raw === "object") {
    for (const [k, v] of Object.entries(raw)) if (Number.isFinite(v)) byPhrase.set(k, v);
  }

  const classScores = {};
  for (const [cls, phrases] of Object.entries(CLASS_PHRASES)) {
    const scores = phrases.map((p) => byPhrase.get(p)).filter((s) => Number.isFinite(s));
    classScores[cls] = scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : -Infinity;
  }

  const ranked = FIRE_TYPES.map((c) => [c, classScores[c]]).sort((a, b) => b[1] - a[1]);
  const [best, second] = ranked;
  const noFireBest = Math.max(
    ...CLASS_PHRASES.no_fire.map((p) => byPhrase.get(p)).filter((s) => Number.isFinite(s)),
    -Infinity,
  );
  if (!Number.isFinite(best[1])) return { label: "unknown", classScores };
  if (best[1] - second[1] < margin) return { label: "unknown", classScores };
  if (best[1] <= noFireBest) return { label: "unknown", classScores };
  return { label: best[0], classScores };
}

/**
 * Vote across frames. Final type = class that wins at least MIN_VOTES frames, else "unknown".
 * @param {string[]} labels per-frame labels ("unknown" for failed / unclear frames)
 */
export function voteFrames(labels, minVotes = MIN_VOTES) {
  const frames = labels.length;
  const counts = new Map();
  for (const l of labels) if (FIRE_TYPES.includes(l)) counts.set(l, (counts.get(l) || 0) + 1);
  let best = null;
  let bestCount = 0;
  for (const [cls, n] of counts) {
    if (n > bestCount) {
      best = cls;
      bestCount = n;
    }
  }
  if (best && bestCount >= minVotes) {
    return { fireType: best, agreement: `${bestCount}/${frames}`, frames };
  }
  // For unknown, agreement shows how many frames agreed on "unknown" (or no frames at all).
  const unknownCount = labels.filter((l) => !FIRE_TYPES.includes(l)).length;
  return { fireType: "unknown", agreement: `${unknownCount}/${frames}`, frames };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function withTimeout(promise, ms) {
  let timer;
  return Promise.race([
    promise,
    new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error(`timed out after ${ms} ms`)), ms);
    }),
  ]).finally(() => clearTimeout(timer));
}

function isRasterImage(buffer, mime) {
  if (!buffer || buffer.length < 4) return false;
  const jpeg = buffer[0] === 0xff && buffer[1] === 0xd8;
  const png = buffer[0] === 0x89 && buffer[1] === 0x50;
  if (jpeg || png) return true;
  return /^image\/(jpe?g|png|webp)$/i.test(String(mime || "")) && !/svg/i.test(String(mime));
}

/**
 * The fire-type engine: frame ring buffer + trigger + vote.
 *
 * @param {object} opts
 * @param {(frame:{buffer:Buffer,mime:string}) => Promise<Array<{label:string,score:number}>>} [opts.classify]
 *        One frame -> phrase scores. Injectable (tests use a fake). Default: SigLIP in a worker.
 * @param {(result:object) => void} [opts.onResult] called with the `fire_type` message
 * @param {(roverKey:string) => boolean} [opts.isSimulator] when true, emit a clearly fake result
 */
export function createFireTypeEngine(opts = {}) {
  const envCfg = fireTypeConfigFromEnv(opts.env);
  const cfg = {
    enabled: opts.enabled ?? envCfg.enabled,
    model: opts.model ?? envCfg.model,
    cooldownMs: opts.cooldownMs ?? envCfg.cooldownMs,
    framesWanted: opts.framesWanted ?? envCfg.framesWanted,
    frameGapMs: opts.frameGapMs ?? 700,
    newFrameWaitMs: opts.newFrameWaitMs ?? 2500,
    timeoutMs: opts.timeoutMs ?? 10000,
    margin: opts.margin ?? MARGIN,
    simDelayMs: opts.simDelayMs ?? 1500,
  };
  const now = opts.now ?? (() => Date.now());
  const log = opts.log ?? ((msg) => process.stderr.write(`[fire-type] ${msg}\n`));
  const onResult = opts.onResult ?? (() => {});
  const isSimulator = opts.isSimulator ?? (() => false);

  let classifier = null; // lazily created default (worker) classifier
  const classify =
    opts.classify ??
    ((frame) => {
      classifier ??= createWorkerClassifier({ model: cfg.model, log });
      return classifier.classify(frame);
    });

  const rings = new Map(); // roverKey -> [{ seq, at, buffer, mime }]
  let seq = 0;
  let busy = false;
  let lastRunAt = -Infinity;
  let last = null;
  let disposed = false;
  let current = null;

  function pushFrame(roverKey, buffer, mime = "image/jpeg") {
    if (!cfg.enabled || disposed) return;
    if (!Buffer.isBuffer(buffer) || !isRasterImage(buffer, mime)) return;
    const key = String(roverKey || "rover");
    let ring = rings.get(key);
    if (!ring) {
      ring = [];
      rings.set(key, ring);
    }
    const prev = ring[ring.length - 1];
    if (prev && prev.buffer.length === buffer.length && prev.buffer.equals(buffer)) return; // identical frame
    ring.push({ seq: ++seq, at: now(), buffer, mime });
    if (ring.length > RING_SIZE) ring.splice(0, ring.length - RING_SIZE);
  }

  function emit(core) {
    const result = {
      type: "fire_type",
      fireType: core.fireType,
      agreement: core.agreement,
      frames: core.frames,
      model: core.model,
      timestamp: new Date(now()).toISOString(),
      note: NOTE,
    };
    last = result;
    try {
      onResult(result);
    } catch (err) {
      log(`onResult failed: ${err?.message || err}`);
    }
    return result;
  }

  /** Wait for a frame newer than `afterSeq` (and at least `minAt`), or give up at the deadline. */
  async function nextFrame(key, afterSeq, minAt) {
    const deadline = now() + cfg.frameGapMs + cfg.newFrameWaitMs;
    for (;;) {
      if (disposed) return null;
      const ring = rings.get(key) || [];
      const candidate = ring[ring.length - 1];
      if (candidate && candidate.seq > afterSeq && candidate.at >= minAt) return candidate;
      if (now() >= deadline) return null;
      await sleep(Math.min(100, Math.max(5, Math.floor(cfg.frameGapMs / 4))));
    }
  }

  async function run(key) {
    if (isSimulator(key)) {
      await sleep(cfg.simDelayMs);
      if (disposed) return null;
      // Clearly fake: lets the whole flow be demoed with no robot and no model download.
      return emit({ fireType: "grease", agreement: "4/5", frames: 5, model: "simulator" });
    }

    const labels = [];
    let lastSeq = 0;
    let lastAt = -Infinity;
    // Start with the newest buffered frame (the fire was just detected), then wait for newer ones.
    for (let i = 0; i < cfg.framesWanted; i++) {
      const frame = await nextFrame(key, lastSeq, i === 0 ? -Infinity : lastAt + cfg.frameGapMs);
      if (!frame) break;
      lastSeq = frame.seq;
      lastAt = frame.at;
      let label = "unknown";
      try {
        const raw = await withTimeout(Promise.resolve().then(() => classify(frame)), cfg.timeoutMs);
        label = scoreFrame(raw, cfg.margin).label;
      } catch (err) {
        log(`frame skipped (${err?.message || err})`);
      }
      labels.push(label);
      if (disposed) return null;
    }
    const vote = voteFrames(labels);
    return emit({ ...vote, model: cfg.model });
  }

  /**
   * Start a classification for this rover. Returns immediately-resolving info about whether it
   * started; the work itself never throws. `done` resolves with the result (or null).
   */
  function trigger(roverKey) {
    const key = String(roverKey || "rover");
    if (!cfg.enabled || disposed) return { started: false, reason: "disabled", done: Promise.resolve(null) };
    if (busy) return { started: false, reason: "busy", done: current ?? Promise.resolve(null) };
    if (now() - lastRunAt < cfg.cooldownMs) {
      return { started: false, reason: "cooldown", done: Promise.resolve(null) };
    }
    busy = true;
    lastRunAt = now();
    current = run(key)
      .catch((err) => {
        log(`classification failed: ${err?.message || err}`);
        return emit({ fireType: "unknown", agreement: "0/0", frames: 0, model: cfg.model });
      })
      .finally(() => {
        busy = false;
        current = null;
      });
    return { started: true, done: current };
  }

  /** Start loading the model in the background (no-op with an injected classifier). */
  function warm() {
    if (!cfg.enabled || opts.classify || disposed) return;
    classifier ??= createWorkerClassifier({ model: cfg.model, log });
    classifier.warm();
  }

  async function dispose() {
    disposed = true;
    rings.clear();
    if (classifier) await classifier.dispose();
  }

  return {
    pushFrame,
    trigger,
    warm,
    dispose,
    getLast: () => last,
    isBusy: () => busy,
    config: cfg,
  };
}

/**
 * Default classifier: SigLIP / CLIP via @huggingface/transformers, inside a worker thread.
 * Only one request may be in flight; a second request while busy is rejected (= "unknown").
 * If the model cannot load, it logs ONE warning and rejects every later call for this run.
 */
export function createWorkerClassifier({ model = DEFAULT_MODEL, log = console.warn } = {}) {
  let worker = null;
  let dead = false;
  let warned = false;
  let nextId = 1;
  let pending = null; // { id, resolve, reject }

  function markDead(reason) {
    dead = true;
    if (!warned) {
      warned = true;
      log(
        `model "${model}" could not load (${reason}). Fire type will be "unknown" until the server restarts. ` +
          `Run \`npm run warm-fire-type\` while online to download it.`,
      );
    }
    if (pending) {
      pending.reject(new Error("model unavailable"));
      pending = null;
    }
    if (worker) {
      worker.terminate().catch(() => {});
      worker = null;
    }
  }

  function ensureWorker() {
    if (worker || dead) return worker;
    worker = new Worker(new URL("./fireTypeWorker.mjs", import.meta.url), {
      workerData: { model, cacheDir: MODEL_CACHE_DIR, template: HYPOTHESIS_TEMPLATE, phrases: ALL_PHRASES },
    });
    worker.unref();
    worker.on("message", (msg) => {
      if (msg?.fatal) {
        markDead(msg.error || "load failed");
        return;
      }
      if (!pending || msg?.id !== pending.id) return;
      const p = pending;
      pending = null;
      if (msg.ok) p.resolve(msg.scores);
      else p.reject(new Error(msg.error || "classification failed"));
    });
    worker.on("error", (err) => markDead(err?.message || String(err)));
    worker.on("exit", (code) => {
      worker = null;
      if (pending) {
        pending.reject(new Error(`worker exited (${code})`));
        pending = null;
      }
    });
    return worker;
  }

  return {
    warm() {
      try {
        ensureWorker()?.postMessage({ op: "warm" });
      } catch (err) {
        markDead(err?.message || String(err));
      }
    },
    classify({ buffer, mime }) {
      if (dead) return Promise.reject(new Error("model unavailable"));
      if (pending) return Promise.reject(new Error("classifier busy"));
      const w = ensureWorker();
      if (!w) return Promise.reject(new Error("model unavailable"));
      return new Promise((resolve, reject) => {
        const id = nextId++;
        pending = { id, resolve, reject };
        // Copy into a fresh ArrayBuffer so we can transfer it without touching the live frame.
        const copy = new Uint8Array(buffer.length);
        copy.set(buffer);
        w.postMessage({ op: "classify", id, mime, bytes: copy.buffer }, [copy.buffer]);
      });
    },
    async dispose() {
      if (pending) {
        pending.reject(new Error("disposed"));
        pending = null;
      }
      if (worker) {
        const w = worker;
        worker = null;
        await w.terminate().catch(() => {});
      }
    },
  };
}
