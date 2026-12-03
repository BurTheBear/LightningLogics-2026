/**
 * Worker thread for the fire-type guess. Runs the model off the server's main thread so the
 * relay, dead-man brake and e-stop never wait on it. One request at a time.
 */
import { parentPort, workerData } from "node:worker_threads";
import { loadZeroShot } from "./fireTypeModel.mjs";

let loading = null;

function load() {
  loading ??= loadZeroShot(workerData).catch((err) => {
    parentPort.postMessage({ fatal: true, error: err?.message || String(err) });
    throw err;
  });
  return loading;
}

parentPort.on("message", async (msg) => {
  if (msg?.op === "warm") {
    load().catch(() => {});
    return;
  }
  if (msg?.op !== "classify") return;
  try {
    const classify = await load();
    const scores = await classify(new Uint8Array(msg.bytes), msg.mime);
    parentPort.postMessage({ id: msg.id, ok: true, scores });
  } catch (err) {
    parentPort.postMessage({ id: msg.id, ok: false, error: err?.message || String(err) });
  }
});
