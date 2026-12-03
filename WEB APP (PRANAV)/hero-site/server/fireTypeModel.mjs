/**
 * Loads the zero-shot image model for the fire-type guess (used by the worker, warm and eval scripts).
 * Kept separate so `fireType.mjs` (and the server) never import the heavy ML library on the main thread.
 */
import { HYPOTHESIS_TEMPLATE, ALL_PHRASES, MODEL_CACHE_DIR, DEFAULT_MODEL } from "./fireType.mjs";

/**
 * @returns {Promise<(buffer: Buffer|Uint8Array, mime?: string) => Promise<Array<{label:string,score:number}>>>}
 */
export async function loadZeroShot({ model = DEFAULT_MODEL, cacheDir = MODEL_CACHE_DIR, phrases = ALL_PHRASES, template = HYPOTHESIS_TEMPLATE } = {}) {
  const { pipeline, env } = await import("@huggingface/transformers");
  env.cacheDir = cacheDir;
  let classifier;
  try {
    // Quantized weights are smaller and faster; fall back to full precision if the model has none.
    classifier = await pipeline("zero-shot-image-classification", model, { dtype: "q8" });
  } catch {
    classifier = await pipeline("zero-shot-image-classification", model);
  }
  return async (buffer, mime = "image/jpeg") => {
    // Decoded with sharp; the model's processor resizes to its input size (224 px for SigLIP base).
    const blob = new Blob([buffer], { type: mime });
    const out = await classifier(blob, phrases, { hypothesis_template: template });
    return Array.isArray(out) ? out.map((r) => ({ label: r.label, score: r.score })) : [];
  };
}
