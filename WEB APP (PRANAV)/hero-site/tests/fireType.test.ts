import { describe, it } from "node:test";
import assert from "node:assert/strict";
import WebSocket from "ws";
import {
  CLASS_PHRASES,
  MARGIN,
  createFireTypeEngine,
  scoreFrame,
  voteFrames,
} from "../server/fireType.mjs";
import { createPyroBackend } from "../server/index.mjs";

type Scores = Array<{ label: string; score: number }>;

/** Phrase scores where `winner` gets `hi` and every other fire class gets `lo`; no_fire gets `noFire`. */
function scoresFor(winner: string | null, { hi = 0.3, lo = 0.05, noFire = 0.02 } = {}): Scores {
  const out: Scores = [];
  for (const [cls, phrases] of Object.entries(CLASS_PHRASES) as Array<[string, string[]]>) {
    const s = cls === "no_fire" ? noFire : cls === winner ? hi : lo;
    for (const label of phrases) out.push({ label, score: s });
  }
  return out;
}

let frameCounter = 0;
/** A unique fake "JPEG" buffer (just needs the JPEG magic bytes). */
function fakeJpeg(): Buffer {
  frameCounter += 1;
  return Buffer.from([0xff, 0xd8, 0xff, 0xe0, frameCounter & 0xff, (frameCounter >> 8) & 0xff, 1, 2, 3]);
}

const quiet = () => {};

/** Engine with fast timings and a fake classifier that returns `perFrame[i]` for the i-th frame. */
function makeEngine(perFrame: Array<Scores | Error | "hang">, extra: Record<string, unknown> = {}) {
  let call = 0;
  let inFlight = 0;
  let maxInFlight = 0;
  const results: Array<Record<string, unknown>> = [];
  const engine = createFireTypeEngine({
    enabled: true,
    model: "fake-model",
    cooldownMs: 0,
    framesWanted: 5,
    frameGapMs: 5,
    newFrameWaitMs: 150,
    timeoutMs: 50,
    log: quiet,
    onResult: (r: Record<string, unknown>) => results.push(r),
    classify: async () => {
      const item = perFrame[Math.min(call, perFrame.length - 1)];
      call += 1;
      inFlight += 1;
      maxInFlight = Math.max(maxInFlight, inFlight);
      try {
        await new Promise((r) => setTimeout(r, 2));
        if (item === "hang") return await new Promise(() => {});
        if (item instanceof Error) throw item;
        return item;
      } finally {
        inFlight -= 1;
      }
    },
    ...extra,
  });
  // Feed fresh frames continuously while a run is going.
  const feeder = setInterval(() => engine.pushFrame("rover", fakeJpeg(), "image/jpeg"), 3);
  return {
    engine,
    results,
    stats: () => ({ calls: call, maxInFlight }),
    stop: async () => {
      clearInterval(feeder);
      await engine.dispose();
    },
  };
}

describe("fire type: per-frame scoring", () => {
  it("picks the class that clearly wins", () => {
    assert.equal(scoreFrame(scoresFor("grease")).label, "grease");
    assert.equal(scoreFrame(scoresFor("electrical")).label, "electrical");
  });

  it("averages the phrases of each class", () => {
    const s = scoresFor("combustible");
    // Drop one combustible phrase score to low; average still wins by margin.
    s.find((x) => x.label === CLASS_PHRASES.combustible[0])!.score = 0.1;
    const { label, classScores } = scoreFrame(s);
    assert.equal(label, "combustible");
    assert.ok(Math.abs(classScores.combustible - (0.1 + 0.3 + 0.3) / 3) < 1e-9);
  });

  it("margin rule: a near-tie is unknown", () => {
    const s = scoresFor("grease", { hi: 0.3, lo: 0.05 });
    for (const p of CLASS_PHRASES.oven_microwave) s.find((x) => x.label === p)!.score = 0.3 - MARGIN / 2;
    assert.equal(scoreFrame(s).label, "unknown");
    for (const p of CLASS_PHRASES.oven_microwave) s.find((x) => x.label === p)!.score = 0.3 - MARGIN * 2;
    assert.equal(scoreFrame(s).label, "grease");
  });

  it("frames where a no_fire phrase wins count as unknown", () => {
    assert.equal(scoreFrame(scoresFor("grease", { hi: 0.3, noFire: 0.4 })).label, "unknown");
  });

  it("empty or junk output is unknown", () => {
    assert.equal(scoreFrame([]).label, "unknown");
    assert.equal(scoreFrame(null as unknown as Scores).label, "unknown");
  });
});

describe("fire type: vote", () => {
  it("5/5 -> that class", () => {
    assert.deepEqual(voteFrames(Array(5).fill("grease")), { fireType: "grease", agreement: "5/5", frames: 5 });
  });
  it("3/5 -> that class", () => {
    const v = voteFrames(["electrical", "unknown", "electrical", "grease", "electrical"]);
    assert.equal(v.fireType, "electrical");
    assert.equal(v.agreement, "3/5");
  });
  it("2/2/1 -> unknown", () => {
    const v = voteFrames(["grease", "grease", "electrical", "electrical", "combustible"]);
    assert.equal(v.fireType, "unknown");
  });
  it("no frames -> unknown", () => {
    assert.deepEqual(voteFrames([]), { fireType: "unknown", agreement: "0/0", frames: 0 });
  });
});

describe("fire type: engine", () => {
  it("classifies 5 frames and emits a fire_type message", async () => {
    const t = makeEngine([scoresFor("grease")]);
    try {
      const { started, done } = t.engine.trigger("rover");
      assert.equal(started, true);
      const r = (await done) as Record<string, unknown>;
      assert.equal(r.type, "fire_type");
      assert.equal(r.fireType, "grease");
      assert.equal(r.agreement, "5/5");
      assert.equal(r.frames, 5);
      assert.equal(r.model, "fake-model");
      assert.equal(r.note, "AI guess, not verified");
      assert.ok(typeof r.timestamp === "string" && !Number.isNaN(Date.parse(r.timestamp as string)));
      assert.equal(t.results.length, 1);
      assert.equal(t.stats().maxInFlight, 1, "only one frame classified at a time");
    } finally {
      await t.stop();
    }
  });

  it("no_fire frames -> unknown", async () => {
    const t = makeEngine([scoresFor(null, { noFire: 0.5 })]);
    try {
      const r = (await t.engine.trigger("rover").done) as Record<string, unknown>;
      assert.equal(r.fireType, "unknown");
    } finally {
      await t.stop();
    }
  });

  it("classifier throws -> unknown, no crash", async () => {
    const t = makeEngine([new Error("boom")]);
    try {
      const r = (await t.engine.trigger("rover").done) as Record<string, unknown>;
      assert.equal(r.fireType, "unknown");
      assert.equal(r.frames, 5);
    } finally {
      await t.stop();
    }
  });

  it("classifier hangs -> each frame times out -> unknown", async () => {
    const t = makeEngine(["hang"]);
    try {
      const r = (await t.engine.trigger("rover").done) as Record<string, unknown>;
      assert.equal(r.fireType, "unknown");
    } finally {
      await t.stop();
    }
  });

  it("3 of 5 frames agree -> that class", async () => {
    const t = makeEngine([
      scoresFor("electrical"),
      new Error("bad frame"),
      scoresFor("electrical"),
      scoresFor(null, { noFire: 0.9 }),
      scoresFor("electrical"),
    ]);
    try {
      const r = (await t.engine.trigger("rover").done) as Record<string, unknown>;
      assert.equal(r.fireType, "electrical");
      assert.equal(r.agreement, "3/5");
    } finally {
      await t.stop();
    }
  });

  it("cooldown blocks a second run; busy blocks overlap", async () => {
    const t = makeEngine([scoresFor("grease")], { cooldownMs: 60_000 });
    try {
      const first = t.engine.trigger("rover");
      assert.equal(first.started, true);
      const overlap = t.engine.trigger("rover");
      assert.equal(overlap.started, false);
      assert.equal(overlap.reason, "busy");
      await first.done;
      const second = t.engine.trigger("rover");
      assert.equal(second.started, false);
      assert.equal(second.reason, "cooldown");
      assert.equal(t.results.length, 1);
    } finally {
      await t.stop();
    }
  });

  it("empty frame buffer -> unknown without calling the model", async () => {
    let calls = 0;
    const results: unknown[] = [];
    const engine = createFireTypeEngine({
      enabled: true,
      cooldownMs: 0,
      frameGapMs: 5,
      newFrameWaitMs: 30,
      log: quiet,
      onResult: (r: unknown) => results.push(r),
      classify: async () => {
        calls += 1;
        return [];
      },
    });
    const r = (await engine.trigger("rover").done) as Record<string, unknown>;
    assert.equal(r.fireType, "unknown");
    assert.equal(r.frames, 0);
    assert.equal(calls, 0);
    await engine.dispose();
  });

  it("ignores identical and non-raster (SVG) frames", async () => {
    let calls = 0;
    const engine = createFireTypeEngine({
      enabled: true,
      cooldownMs: 0,
      frameGapMs: 5,
      newFrameWaitMs: 30,
      log: quiet,
      classify: async () => {
        calls += 1;
        return scoresFor("grease");
      },
    });
    const same = fakeJpeg();
    engine.pushFrame("rover", same, "image/jpeg");
    engine.pushFrame("rover", Buffer.from(same), "image/jpeg");
    engine.pushFrame("rover", Buffer.from("<svg></svg>"), "image/svg+xml");
    const r = (await engine.trigger("rover").done) as Record<string, unknown>;
    assert.equal(calls, 1);
    assert.equal(r.frames, 1);
    await engine.dispose();
  });

  it("disabled engine never runs", async () => {
    const engine = createFireTypeEngine({ enabled: false, log: quiet, classify: async () => [] });
    assert.equal(engine.trigger("rover").started, false);
    await engine.dispose();
  });

  it("simulator mode emits a clearly fake result", async () => {
    const engine = createFireTypeEngine({
      enabled: true,
      cooldownMs: 0,
      simDelayMs: 1,
      log: quiet,
      isSimulator: () => true,
      classify: async () => {
        throw new Error("should not be called");
      },
    });
    const r = (await engine.trigger("rover").done) as Record<string, unknown>;
    assert.equal(r.model, "simulator");
    assert.equal(r.fireType, "grease");
    assert.equal(r.agreement, "4/5");
    await engine.dispose();
  });
});

describe("fire type: server wiring", () => {
  function nextMessage(ws: WebSocket, match: (m: Record<string, unknown>) => boolean, timeoutMs = 4000) {
    return new Promise<Record<string, unknown>>((resolve, reject) => {
      const timer = setTimeout(() => {
        ws.off("message", onMsg);
        reject(new Error("timed out waiting for message"));
      }, timeoutMs);
      function onMsg(data: WebSocket.RawData) {
        let m: Record<string, unknown>;
        try {
          m = JSON.parse(String(data));
        } catch {
          return;
        }
        if (match(m)) {
          clearTimeout(timer);
          ws.off("message", onMsg);
          resolve(m);
        }
      }
      ws.on("message", onMsg);
    });
  }

  function open(url: string) {
    return new Promise<WebSocket>((resolve, reject) => {
      const ws = new WebSocket(url);
      ws.once("open", () => resolve(ws));
      ws.once("error", reject);
    });
  }

  it("fire start -> operators get fire_type; relay stays fast while classifying", async () => {
    const code = "FIRE01";
    // Slow fake classifier (150 ms per frame, synchronous-free) to prove the relay isn't blocked.
    const backend = createPyroBackend({
      port: 0,
      pairingCode: code,
      fireTypeClassifier: async () => {
        await new Promise((r) => setTimeout(r, 150));
        return scoresFor("combustible");
      },
      fireType: { cooldownMs: 0, frameGapMs: 20, newFrameWaitMs: 400, timeoutMs: 1000, log: quiet },
    });
    const { port } = await backend.start();
    const rover = await open(`ws://127.0.0.1:${port}/ws?role=rover&code=${code}`);
    const op = await open(`ws://127.0.0.1:${port}/ws?role=operator&code=${code}`);
    const feeder = setInterval(() => {
      rover.send(JSON.stringify({ type: "camera_frame", mime: "image/jpeg", data: fakeJpeg().toString("base64") }));
    }, 15);
    try {
      await new Promise((r) => setTimeout(r, 60));
      const resultP = nextMessage(op, (m) => m.type === "fire_type", 6000);
      rover.send(JSON.stringify({ type: "telemetry", payload: { fireActive: true, confidence: 0.9 } }));

      // While the classification runs, ping round-trips must stay fast.
      await new Promise((r) => setTimeout(r, 100));
      const t0 = Date.now();
      op.send(JSON.stringify({ type: "ping", t: t0 }));
      await nextMessage(op, (m) => m.type === "pong" && m.t === t0);
      assert.ok(Date.now() - t0 < 100, `pong took ${Date.now() - t0} ms`);

      const result = await resultP;
      assert.equal(result.fireType, "combustible");
      assert.equal(result.note, "AI guess, not verified");

      const res = await fetch(`http://127.0.0.1:${port}/api/fire-type?code=${code}`);
      const body = (await res.json()) as { ok: boolean; fireType: { fireType: string } };
      assert.equal(body.ok, true);
      assert.equal(body.fireType.fireType, "combustible");
      const denied = await fetch(`http://127.0.0.1:${port}/api/fire-type`);
      assert.equal(denied.status, 401);
      assert.equal((backend.getPublicStatus() as { fireType: { fireType: string } }).fireType.fireType, "combustible");
    } finally {
      clearInterval(feeder);
      rover.close();
      op.close();
      await backend.stop();
    }
  });
});
