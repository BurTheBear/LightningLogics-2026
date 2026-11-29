import { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";

import { createFoleyEngine } from "../src/audio/foley.ts";
import type { FoleyChimeKind, FoleyEngine } from "../src/audio/foley.ts";

interface ParamCall {
  method: "setValueAtTime" | "linearRampToValueAtTime" | "exponentialRampToValueAtTime" | "setTargetAtTime";
  value: number;
  time: number;
  timeConstant?: number;
}

class MockAudioParam {
  value: number;
  calls: ParamCall[] = [];

  constructor(initial = 0) {
    this.value = initial;
  }

  setValueAtTime(value: number, time: number): this {
    this.value = value;
    this.calls.push({ method: "setValueAtTime", value, time });
    return this;
  }

  linearRampToValueAtTime(value: number, time: number): this {
    this.value = value;
    this.calls.push({ method: "linearRampToValueAtTime", value, time });
    return this;
  }

  exponentialRampToValueAtTime(value: number, time: number): this {
    this.value = value;
    this.calls.push({ method: "exponentialRampToValueAtTime", value, time });
    return this;
  }

  setTargetAtTime(value: number, time: number, timeConstant: number): this {
    this.value = value;
    this.calls.push({ method: "setTargetAtTime", value, time, timeConstant });
    return this;
  }
}

class MockAudioNode {
  connectedTo = new Set<unknown>();
  disconnected = false;

  connect(dest: unknown): unknown {
    this.disconnected = false;
    this.connectedTo.add(dest);
    return dest;
  }

  disconnect(): void {
    this.connectedTo.clear();
    this.disconnected = true;
  }
}

class MockGainNode extends MockAudioNode {
  gain = new MockAudioParam(1);
}

class MockBiquadFilterNode extends MockAudioNode {
  type: BiquadFilterType = "lowpass";
  frequency = new MockAudioParam(350);
  Q = new MockAudioParam(1);
}

class MockDynamicsCompressorNode extends MockAudioNode {
  threshold = new MockAudioParam(-24);
  knee = new MockAudioParam(30);
  ratio = new MockAudioParam(12);
  attack = new MockAudioParam(0.003);
  release = new MockAudioParam(0.25);
}

class MockOscillatorNode extends MockAudioNode {
  type: OscillatorType = "sine";
  frequency = new MockAudioParam(440);
  started = false;
  stopped = false;
  startTime = 0;
  stopTime: number | null = null;
  onended: (() => void) | null = null;

  start(when = 0): void {
    this.started = true;
    this.startTime = when;
  }

  stop(when?: number): void {
    this.stopped = true;
    this.stopTime = when ?? this.startTime;
  }
}

class MockAudioBuffer {
  readonly sampleRate: number;
  readonly length: number;
  readonly duration: number;
  readonly numberOfChannels: number;
  private readonly channels: Float32Array[];

  constructor(numberOfChannels: number, length: number, sampleRate: number) {
    this.numberOfChannels = numberOfChannels;
    this.length = length;
    this.sampleRate = sampleRate;
    this.duration = length / sampleRate;
    this.channels = Array.from({ length: numberOfChannels }, () => new Float32Array(length));
  }

  getChannelData(channel: number): Float32Array {
    return this.channels[channel];
  }
}

class MockAudioBufferSourceNode extends MockAudioNode {
  buffer: MockAudioBuffer | null = null;
  loop = false;
  started = false;
  stopped = false;
  startTime = 0;
  stopTime: number | null = null;
  onended: (() => void) | null = null;

  start(when = 0): void {
    this.started = true;
    this.startTime = when;
  }

  stop(when?: number): void {
    this.stopped = true;
    this.stopTime = when ?? this.startTime;
  }
}

interface AudioEnvHarness {
  contexts: MockAudioContext[];
  setActivation: (isActive: boolean, hasBeenActive: boolean) => void;
  setVisibility: (state: "visible" | "hidden") => void;
  dispatchWindowEvent: (type: string, isTrusted?: boolean) => void;
  getWindowListenerCount: (type: string) => number;
  getDocumentListenerCount: (type: string) => number;
  restore: () => void;
}

class MockAudioContext {
  sampleRate = 48000;
  currentTime = 1.0;
  state: AudioContextState = "running";
  destination = { kind: "destination" };

  resumeCalls = 0;
  suspendCalls = 0;
  closeCalls = 0;

  gains: MockGainNode[] = [];
  filters: MockBiquadFilterNode[] = [];
  compressors: MockDynamicsCompressorNode[] = [];
  oscillators: MockOscillatorNode[] = [];
  bufferSources: MockAudioBufferSourceNode[] = [];
  buffers: MockAudioBuffer[] = [];

  constructor(initialState: AudioContextState = "running") {
    this.state = initialState;
  }

  createGain(): MockGainNode {
    const node = new MockGainNode();
    this.gains.push(node);
    return node;
  }

  createBiquadFilter(): MockBiquadFilterNode {
    const node = new MockBiquadFilterNode();
    this.filters.push(node);
    return node;
  }

  createDynamicsCompressor(): MockDynamicsCompressorNode {
    const node = new MockDynamicsCompressorNode();
    this.compressors.push(node);
    return node;
  }

  createOscillator(): MockOscillatorNode {
    const node = new MockOscillatorNode();
    this.oscillators.push(node);
    return node;
  }

  createBuffer(channels: number, length: number, sampleRate: number): MockAudioBuffer {
    const buf = new MockAudioBuffer(channels, length, sampleRate);
    this.buffers.push(buf);
    return buf;
  }

  createBufferSource(): MockAudioBufferSourceNode {
    const node = new MockAudioBufferSourceNode();
    this.bufferSources.push(node);
    return node;
  }

  async resume(): Promise<void> {
    this.resumeCalls += 1;
    if (this.state !== "closed") {
      this.state = "running";
    }
  }

  async suspend(): Promise<void> {
    this.suspendCalls += 1;
    if (this.state !== "closed") {
      this.state = "suspended";
    }
  }

  async close(): Promise<void> {
    this.closeCalls += 1;
    this.state = "closed";
  }
}

const activeHarnesses: AudioEnvHarness[] = [];

function installMockAudioEnv(
  options: {
    isActive?: boolean;
    hasBeenActive?: boolean;
    initialContextState?: AudioContextState;
    visibilityState?: "visible" | "hidden";
  } = {},
): AudioEnvHarness {
  const prevWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
  const prevDocument = Object.getOwnPropertyDescriptor(globalThis, "document");
  const prevNavigator = Object.getOwnPropertyDescriptor(globalThis, "navigator");

  const contexts: MockAudioContext[] = [];
  const winListeners = new Map<string, Set<(ev?: Event) => void>>();
  const docListeners = new Map<string, Set<(ev?: Event) => void>>();

  let activation = {
    isActive: options.isActive ?? true,
    hasBeenActive: options.hasBeenActive ?? true,
  };
  let visibilityState: "visible" | "hidden" = options.visibilityState ?? "visible";

  class TrackedAudioContext extends MockAudioContext {
    constructor() {
      super(options.initialContextState ?? "running");
      contexts.push(this);
    }
  }

  const mockWindow = {
    AudioContext: TrackedAudioContext,
    addEventListener(type: string, cb: (ev?: Event) => void) {
      let set = winListeners.get(type);
      if (!set) {
        set = new Set();
        winListeners.set(type, set);
      }
      set.add(cb);
    },
    removeEventListener(type: string, cb: (ev?: Event) => void) {
      winListeners.get(type)?.delete(cb);
    },
  };

  const mockDocument = {
    get visibilityState() {
      return visibilityState;
    },
    get hidden() {
      return visibilityState === "hidden";
    },
    addEventListener(type: string, cb: (ev?: Event) => void) {
      let set = docListeners.get(type);
      if (!set) {
        set = new Set();
        docListeners.set(type, set);
      }
      set.add(cb);
    },
    removeEventListener(type: string, cb: (ev?: Event) => void) {
      docListeners.get(type)?.delete(cb);
    },
  };

  const mockNavigator = {
    get userActivation() {
      return activation;
    },
  };

  Object.defineProperty(globalThis, "window", {
    value: mockWindow,
    configurable: true,
    writable: true,
  });
  Object.defineProperty(globalThis, "document", {
    value: mockDocument,
    configurable: true,
    writable: true,
  });
  Object.defineProperty(globalThis, "navigator", {
    value: mockNavigator,
    configurable: true,
    writable: true,
  });

  const harness: AudioEnvHarness = {
    contexts,
    setActivation(isActive: boolean, hasBeenActive: boolean) {
      activation = { isActive, hasBeenActive };
    },
    setVisibility(next: "visible" | "hidden") {
      visibilityState = next;
      const listeners = Array.from(docListeners.get("visibilitychange") ?? []);
      for (const fn of listeners) {
        fn({ type: "visibilitychange" } as Event);
      }
    },
    dispatchWindowEvent(type: string, isTrusted = true) {
      const listeners = Array.from(winListeners.get(type) ?? []);
      for (const fn of listeners) {
        fn({ type, isTrusted } as Event);
      }
    },
    getWindowListenerCount(type: string) {
      return winListeners.get(type)?.size ?? 0;
    },
    getDocumentListenerCount(type: string) {
      return docListeners.get(type)?.size ?? 0;
    },
    restore() {
      if (prevWindow) {
        Object.defineProperty(globalThis, "window", prevWindow);
      } else {
        delete (globalThis as Record<string, unknown>).window;
      }
      if (prevDocument) {
        Object.defineProperty(globalThis, "document", prevDocument);
      } else {
        delete (globalThis as Record<string, unknown>).document;
      }
      if (prevNavigator) {
        Object.defineProperty(globalThis, "navigator", prevNavigator);
      } else {
        delete (globalThis as Record<string, unknown>).navigator;
      }
    },
  };

  activeHarnesses.push(harness);
  return harness;
}

const activeEngines: FoleyEngine[] = [];
function track(engine: FoleyEngine): FoleyEngine {
  activeEngines.push(engine);
  return engine;
}

afterEach(() => {
  while (activeEngines.length > 0) {
    activeEngines.pop()?.dispose();
  }
  while (activeHarnesses.length > 0) {
    activeHarnesses.pop()?.restore();
  }
});

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

describe("Procedural Web Audio Foley Engine", () => {
  it("1. Strictly defers AudioContext construction until a real user gesture (zero autoplay warnings)", () => {
    const env = installMockAudioEnv({ isActive: false, hasBeenActive: false });
    const foley = track(createFoleyEngine());

    assert.equal(foley.isEnabled(), false);
    assert.equal(env.contexts.length, 0);

    // Programmatic enable prior to user activation must NOT create an AudioContext.
    foley.setEnabled(true);
    assert.equal(foley.isEnabled(), true);
    assert.equal(env.contexts.length, 0);
    assert.equal(env.getWindowListenerCount("pointerdown"), 1);
    assert.equal(env.getWindowListenerCount("click"), 1);

    // Untrusted synthetic events with no userActivation must NOT unlock AudioContext.
    env.dispatchWindowEvent("click", false);
    assert.equal(env.contexts.length, 0);

    // Calling playChime or updateContinuous before unlock is a safe zero-warning no-op.
    foley.playChime("confirm");
    foley.updateContinuous(0.5, 1.0, true);
    assert.equal(env.contexts.length, 0);

    // Real trusted pointerdown gesture unlocks AudioContext cleanly.
    env.setActivation(true, true);
    env.dispatchWindowEvent("pointerdown", true);
    assert.equal(env.contexts.length, 1);
    assert.equal(env.getWindowListenerCount("pointerdown"), 0);
    assert.equal(env.getWindowListenerCount("click"), 0);
  });

  it("2. Muting smoothly fades, disconnects continuous graph, and suspends AudioContext for zero CPU cost", async () => {
    const env = installMockAudioEnv({ isActive: true, hasBeenActive: true });
    const foley = track(createFoleyEngine());

    foley.setEnabled(true);
    assert.equal(env.contexts.length, 1);
    const ctx = env.contexts[0];
    assert.equal(ctx.state, "running");

    // Continuous graph has 2 motor oscillators + 3 noise sources (crackle, fire bed, steam bed)
    assert.equal(ctx.oscillators.length, 2);
    assert.equal(ctx.bufferSources.length, 3);
    const masterGain = ctx.gains[0];
    assert.equal(masterGain.connectedTo.has(ctx.destination), true);

    // Mute -> fades immediately, then tears down continuous sources & suspends after 180ms
    foley.setEnabled(false);
    assert.equal(foley.isEnabled(), false);

    // updateContinuous while muted must be a strict no-op
    const gainCallsAtMute = masterGain.gain.calls.length;
    foley.updateContinuous(0.8, 1.0, true);
    assert.equal(masterGain.gain.calls.length, gainCallsAtMute);

    await sleep(230);

    assert.equal(ctx.suspendCalls, 1);
    assert.equal(ctx.state, "suspended");
    assert.equal(masterGain.connectedTo.size, 0);
    for (const osc of ctx.oscillators) {
      assert.equal(osc.stopped, true);
    }
    for (const src of ctx.bufferSources) {
      assert.equal(src.stopped, true);
    }

    // Re-enabling rebuilds continuous graph cleanly reusing cached noise buffers
    const bufferCountBefore = ctx.buffers.length;
    foley.setEnabled(true);
    assert.equal(ctx.resumeCalls, 1);
    assert.equal(ctx.buffers.length, bufferCountBefore);
    assert.equal(masterGain.connectedTo.has(ctx.destination), true);
    assert.equal(ctx.oscillators.length, 4);
    assert.equal(ctx.bufferSources.length, 6);
  });

  it("3. Tab hidden (visibilitychange) smoothly suspends & disconnects; returning visible resumes cleanly", async () => {
    const env = installMockAudioEnv({ isActive: true, hasBeenActive: true });
    const foley = track(createFoleyEngine());

    foley.setEnabled(true);
    const ctx = env.contexts[0];
    assert.equal(env.getDocumentListenerCount("visibilitychange"), 1);

    env.setVisibility("hidden");
    await sleep(190);

    assert.equal(ctx.suspendCalls, 1);
    assert.equal(ctx.state, "suspended");
    assert.equal(ctx.gains[0].connectedTo.size, 0);

    // Chimes while hidden must not fire or resume the context
    const oscCountWhileHidden = ctx.oscillators.length;
    foley.playChime("alert");
    assert.equal(ctx.oscillators.length, oscCountWhileHidden);
    assert.equal(ctx.resumeCalls, 0);

    // Returning to visible resumes cleanly without constructing a second AudioContext
    env.setVisibility("visible");
    assert.equal(env.contexts.length, 1);
    assert.equal(ctx.resumeCalls, 1);
    assert.equal(ctx.gains[0].connectedTo.has(ctx.destination), true);
  });

  it("4. Synthesizes damped servo pitch sweep, cancellable cloth whoosh, crisp E-Stop snap, and organic fire-to-steam crossfade", async () => {
    const env = installMockAudioEnv({ isActive: true, hasBeenActive: true });
    const foley = track(createFoleyEngine());
    foley.setEnabled(true);
    const ctx = env.contexts[0];

    // Verify 3 distinct noise buffers exist (white, pink, crackle) with non-zero signal
    assert.equal(ctx.buffers.length, 3);
    for (const buf of ctx.buffers) {
      const data = buf.getChannelData(0);
      let energy = 0;
      for (let i = 0; i < Math.min(4096, data.length); i++) {
        energy += Math.abs(data[i]);
      }
      assert.ok(energy > 0, "Procedural noise buffer should contain signal energy");
    }

    // A) Damped servo whirr pitch sweep
    const oscBeforeServo = ctx.oscillators.length;
    foley.playChime("servo");
    const servoOscs = ctx.oscillators.slice(oscBeforeServo);
    // stator + sub + pwm + damped end-stop settle
    assert.equal(servoOscs.length, 4);
    const statorRamp = servoOscs[0].frequency.calls;
    assert.ok(
      statorRamp.some((c) => c.method === "exponentialRampToValueAtTime" && c.value > 400),
      "Servo stator should accelerate upward",
    );
    assert.ok(
      statorRamp.some((c) => c.method === "exponentialRampToValueAtTime" && c.value < 200),
      "Servo stator should damp downward at end of arm sweep",
    );

    // B) E-Stop mid-deployment cuts active servo, cancels pending cloth drop, and plays tactile snap
    const srcBeforeEstop = ctx.bufferSources.length;
    const oscBeforeEstop = ctx.oscillators.length;
    foley.playChime("estop");
    // 2 crisp noise clicks (primary snap + secondary detent) + 2 oscillators (thud + metallic ping)
    assert.equal(ctx.bufferSources.length - srcBeforeEstop, 2);
    assert.equal(ctx.oscillators.length - oscBeforeEstop, 2);

    // Wait past servo->cloth release window (780ms) to prove E-Stop cancelled phantom cloth drop
    const srcAfterEstop = ctx.bufferSources.length;
    await sleep(820);
    assert.equal(
      ctx.bufferSources.length,
      srcAfterEstop,
      "E-Stop must cancel scheduled blanket cloth whoosh",
    );

    // C) Direct cloth whoosh chime produces pink air + rim settle + white textile weave layers
    const srcBeforeCloth = ctx.bufferSources.length;
    foley.playChime("cloth");
    assert.equal(ctx.bufferSources.length - srcBeforeCloth, 3);

    // D) Organic warm low-pass skillet crackle -> extinguishing steam crossfade
    // Locate continuous fire crackle lowpass (initial 1900Hz) and steam bed bandpass (initial 1850Hz)
    const crackleLp = ctx.filters.find(
      (f) => f.type === "lowpass" && f.frequency.calls[0]?.value === 1900,
    );
    const steamBp = ctx.filters.find(
      (f) => f.type === "bandpass" && f.frequency.calls[0]?.value === 1850,
    );
    assert.ok(crackleLp, "Expected warm low-pass skillet crackle filter");
    assert.ok(steamBp, "Expected organic extinguishing steam bandpass filter");
    if (!crackleLp || !steamBp) {
      return;
    }

    // Burn steadily at full fire intensity
    foley.updateContinuous(0, 1.0, true);
    const fullFireCutoff = crackleLp.frequency.value;
    assert.ok(fullFireCutoff > 2500, `Expected warm open skillet cutoff, got ${fullFireCutoff}`);

    // Smother fire smoothly (1.0 -> 0.5 -> 0.1 -> 0.0)
    await sleep(16);
    foley.updateContinuous(0, 0.55, true);
    await sleep(16);
    foley.updateContinuous(0, 0.12, true);
    await sleep(16);
    foley.updateContinuous(0, 0.0, true);

    // Crackle low-pass muffles downward while steam bed filter & gain swell organically
    assert.ok(
      crackleLp.frequency.value < fullFireCutoff - 1000,
      "Skillet crackle filter should muffle downward as blanket smothers pan",
    );
    assert.ok(
      steamBp.frequency.calls.some((c) => c.method === "setTargetAtTime" && c.value > 1400),
      "Extinguishing steam bed should swell organically during smothering",
    );

    // E) All backward-compatible chime kinds execute without throwing
    const allKinds: FoleyChimeKind[] = ["confirm", "alert", "estop", "steam", "servo", "cloth"];
    for (const kind of allKinds) {
      foley.playChime(kind);
    }
  });

  it("5. dispose() removes all listeners, stops active voices, closes AudioContext, and degrades safely without window", () => {
    // Without window (Node environment): safe no-op
    const bare = createFoleyEngine();
    bare.setEnabled(true);
    assert.equal(bare.isEnabled(), false);
    bare.updateContinuous(0.5, 0.8, true);
    bare.playChime("confirm");
    bare.dispose();

    // With mock browser env: full teardown
    const env = installMockAudioEnv({ isActive: true, hasBeenActive: true });
    const foley = createFoleyEngine();
    foley.setEnabled(true);
    foley.playChime("servo");
    const ctx = env.contexts[0];

    foley.dispose();
    assert.equal(foley.isEnabled(), false);
    assert.equal(env.getDocumentListenerCount("visibilitychange"), 0);
    assert.equal(ctx.closeCalls, 1);
    assert.equal(ctx.state, "closed");

    // Idempotent second dispose & post-dispose calls do nothing
    foley.dispose();
    foley.setEnabled(true);
    assert.equal(foley.isEnabled(), false);
    assert.equal(env.contexts.length, 1);
  });
});
