import { describe, it } from "node:test";
import assert from "node:assert/strict";

import {
  HARDWARE_PACKET_LIMITS,
  createHardwareBridge,
  isWebSerialSupported,
  parseHardwarePacket,
  validateCompanionWsUrl,
  type HardwareBridgeError,
  type HardwarePacket,
  type HardwarePacketMeta,
  type SerialLike,
  type SerialPortLike,
  type WebSocketLike,
} from "../src/bridge/hardwareBridge.ts";

function createMockSerialProvider(chunks: string[]): {
  serial: SerialLike;
  written: string[];
} {
  const encoder = new TextEncoder();
  const written: string[] = [];

  const serial: SerialLike = {
    async requestPort(): Promise<SerialPortLike> {
      let chunkIndex = 0;
      const readable = new ReadableStream<Uint8Array>({
        pull(controller) {
          if (chunkIndex < chunks.length) {
            controller.enqueue(encoder.encode(chunks[chunkIndex++]));
          } else {
            controller.close();
          }
        },
      });
      const writable = new WritableStream<Uint8Array>({
        write(chunk) {
          written.push(new TextDecoder().decode(chunk));
        },
      });
      return {
        readable,
        writable,
        async open() {},
        async close() {},
      };
    },
  };

  return { serial, written };
}

function createMockWebSocketFactory(): {
  factory: (url: string) => WebSocketLike;
  waitForSocket: () => Promise<
    WebSocketLike & {
      sent: string[];
      emitOpen: () => void;
      emitMessage: (data: string | ArrayBuffer) => void;
      emitClose: () => void;
    }
  >;
} {
  type MockSocket = WebSocketLike & {
    sent: string[];
    emitOpen: () => void;
    emitMessage: (data: string | ArrayBuffer) => void;
    emitClose: () => void;
  };

  let latest: MockSocket | null = null;
  let resolveWaiting: ((socket: MockSocket) => void) | null = null;

  const factory = (): WebSocketLike => {
    const sent: string[] = [];
    const socket: MockSocket = {
      readyState: 0,
      OPEN: 1,
      onopen: null,
      onmessage: null,
      onerror: null,
      onclose: null,
      sent,
      send(data: string | ArrayBufferLike | Blob | ArrayBufferView) {
        sent.push(String(data));
      },
      close() {
        socket.readyState = 3;
      },
      emitOpen() {
        socket.readyState = 1;
        socket.onopen?.({} as Event);
      },
      emitMessage(data: string | ArrayBuffer) {
        socket.onmessage?.({ data } as MessageEvent);
      },
      emitClose() {
        socket.readyState = 3;
        socket.onclose?.({} as CloseEvent);
      },
    };
    latest = socket;
    if (resolveWaiting) {
      const resolve = resolveWaiting;
      resolveWaiting = null;
      resolve(socket);
    }
    return socket;
  };

  return {
    factory,
    waitForSocket() {
      if (latest) {
        return Promise.resolve(latest);
      }
      return new Promise<MockSocket>((resolve) => {
        resolveWaiting = resolve;
      });
    },
  };
}

describe("parseHardwarePacket", () => {
  it("1. parses a valid fire packet and preserves in-range telemetry fields", () => {
    const raw = JSON.stringify({
      type: "fire",
      confidence: 0.964,
      standoff_cm: 42,
      zone: "  Grill · Pan #2  ",
      inference_ms: 18,
      battery_pct: 86,
      timestamp: "2026-11-28T13:00:00.000Z",
      reason: "  Thermal flame signature  ",
    });

    const packet = parseHardwarePacket(raw);
    assert.deepEqual(packet, {
      type: "fire",
      confidence: 0.964,
      standoff_cm: 42,
      zone: "Grill · Pan #2",
      inference_ms: 18,
      battery_pct: 86,
      timestamp: "2026-11-28T13:00:00.000Z",
      reason: "Thermal flame signature",
    });
  });

  it("clamps fire confidence to [0, 1] and standoff_cm to [5, 400] (plus optional metrics)", () => {
    const high = parseHardwarePacket(
      JSON.stringify({
        type: "fire",
        confidence: 96.4,
        standoff_cm: 9999,
        inference_ms: 50000,
        battery_pct: 145,
      }),
    );
    assert.ok(high);
    assert.equal(high.type, "fire");
    assert.equal(high.confidence, HARDWARE_PACKET_LIMITS.confidenceMax);
    assert.equal(high.standoff_cm, HARDWARE_PACKET_LIMITS.standoffCmMax);
    assert.equal(high.inference_ms, 10000);
    assert.equal(high.battery_pct, 100);

    const low = parseHardwarePacket(
      JSON.stringify({
        type: "fire",
        confidence: -0.75,
        standoff_cm: -12,
        inference_ms: -5,
        battery_pct: -10,
      }),
    );
    assert.ok(low);
    assert.equal(low.type, "fire");
    assert.equal(Object.is(low.confidence, 0), true);
    assert.equal(low.standoff_cm, HARDWARE_PACKET_LIMITS.standoffCmMin);
    assert.equal(Object.is(low.inference_ms, 0), true);
    assert.equal(Object.is(low.battery_pct, 0), true);

    // Zero standoff also clamps up to the 5 cm minimum; omitted fields fall back cleanly.
    const minimalFire = parseHardwarePacket('{"type":"fire","standoff_cm":0}');
    assert.deepEqual(minimalFire, {
      type: "fire",
      confidence: 0,
      standoff_cm: 5,
    });

    const defaultsFire = parseHardwarePacket('{"state":"fire"}');
    assert.deepEqual(defaultsFire, {
      type: "fire",
      confidence: 0,
      standoff_cm: HARDWARE_PACKET_LIMITS.defaultStandoffCm,
    });
  });

  it("2. returns null safely without throwing on malformed JSON, missing type, and invalid fields", () => {
    const malformedInputs: unknown[] = [
      "",
      "   \r\n\t ",
      "{not valid json",
      '{"type":"fire",}',
      "null",
      "42",
      "true",
      '"fire"',
      '["fire", 0.9, 42]',
      "{}",
      '{"confidence":0.9,"standoff_cm":40}',
      '{"type":"smoke","confidence":0.9,"standoff_cm":40}',
      '{"type":"","confidence":0.9,"standoff_cm":40}',
      '{"type":123,"confidence":0.9,"standoff_cm":40}',
      '{"type":"invalid","state":"fire","confidence":0.9,"standoff_cm":40}',
      '{"type":"fire","confidence":"0.9","standoff_cm":40}',
      '{"type":"fire","confidence":0.9,"standoff_cm":"40"}',
      '{"type":"fire","confidence":null,"standoff_cm":40}',
      `{"type":"fire","zone":"${"x".repeat(HARDWARE_PACKET_LIMITS.maxPacketBytes + 16)}"}`,
      null,
      undefined,
      123,
      { type: "fire", confidence: 0.9, standoff_cm: 40 },
    ];

    for (const input of malformedInputs) {
      assert.doesNotThrow(() => {
        const result = parseHardwarePacket(input as string);
        assert.equal(result, null, `Expected null for input: ${String(input)}`);
      });
    }
  });

  it("rejects prototype-pollution payloads safely without throwing or polluting Object.prototype", () => {
    const pollutionPayloads = [
      '{"__proto__":{"polluted":true}}',
      '{"__proto__":{"type":"fire","confidence":0.99,"standoff_cm":30}}',
      '{"constructor":{"prototype":{"polluted":true}}}',
      '{"prototype":{"polluted":true}}',
      '{"type":"__proto__","confidence":0.5,"standoff_cm":40}',
      '{"type":"constructor","confidence":0.5,"standoff_cm":40}',
      '{"type":"toString","confidence":0.5,"standoff_cm":40}',
      '{"state":"__proto__","confidence":0.5,"standoff_cm":40}',
    ];

    for (const payload of pollutionPayloads) {
      assert.doesNotThrow(() => {
        assert.equal(parseHardwarePacket(payload), null, `Expected null for: ${payload}`);
      });
    }

    // Even when paired with a valid type, dangerous keys are never copied onto the output packet.
    const mixed = parseHardwarePacket(
      '{"__proto__":{"polluted":true},"constructor":{"prototype":{"polluted":true}},"type":"fire","confidence":0.8,"standoff_cm":35}',
    );
    assert.ok(mixed);
    assert.deepEqual(mixed, { type: "fire", confidence: 0.8, standoff_cm: 35 });
    assert.equal(Object.prototype.hasOwnProperty.call(mixed, "__proto__"), false);
    assert.equal(Object.prototype.hasOwnProperty.call(mixed, "constructor"), false);
    assert.equal("polluted" in ({} as Record<string, unknown>), false);
  });
});

describe("createHardwareBridge E-Stop priority & emergency state", () => {
  it("3. latches emergency state on estop, invokes onEstop before onPacket, and overrides subsequent packets until clearEstop()", async () => {
    const callOrder: string[] = [];
    const seenPackets: Array<{ packet: HardwarePacket; meta: HardwarePacketMeta }> = [];
    const seenEstops: Array<{ packet: HardwarePacket; meta: HardwarePacketMeta }> = [];

    const bridge = createHardwareBridge({
      serialProvider: null,
      onEstop(packet, meta) {
        callOrder.push(`estop:${packet.type}`);
        seenEstops.push({ packet, meta });
      },
      onPacket(packet, meta) {
        callOrder.push(`packet:${packet.type}:override=${meta.estopOverrideApplied}`);
        seenPackets.push({ packet, meta });
      },
    });

    try {
      const firePkt = bridge.ingestDigitalTwinPacket(
        '{"type":"fire","confidence":0.95,"standoff_cm":40,"zone":"Grill"}',
      );
      assert.ok(firePkt);
      assert.equal(firePkt.type, "fire");
      assert.equal(bridge.isEstopLatched(), false);
      assert.equal(seenEstops.length, 0);

      // Incoming estop packet latches emergency state and fires onEstop before onPacket.
      const estopPkt = bridge.ingestDigitalTwinPacket(
        '{"type":"estop","reason":"Hardware bumper kill switch"}',
      );
      assert.ok(estopPkt);
      assert.equal(estopPkt.type, "estop");
      assert.equal(estopPkt.confidence, 1);
      assert.equal(estopPkt.standoff_cm, HARDWARE_PACKET_LIMITS.defaultStandoffCm);
      assert.equal(estopPkt.reason, "Hardware bumper kill switch");
      assert.equal(bridge.isEstopLatched(), true);
      assert.equal(bridge.getState().estopLatched, true);
      assert.equal(bridge.getState().lastPacket?.type, "estop");
      assert.equal(seenEstops.length, 1);
      assert.equal(seenEstops[0].meta.estopOverrideApplied, false);

      // Subsequent fire and clear packets are forced to type="estop" while latched.
      const overriddenFire = bridge.ingestDigitalTwinPacket(
        '{"type":"fire","confidence":0.99,"standoff_cm":20}',
      );
      const overriddenClear = bridge.ingestDigitalTwinPacket(
        '{"type":"clear","confidence":0,"standoff_cm":80}',
      );
      assert.equal(overriddenFire?.type, "estop");
      assert.equal(overriddenClear?.type, "estop");
      assert.equal(bridge.isEstopLatched(), true);
      assert.equal(seenPackets.at(-2)?.meta.estopOverrideApplied, true);
      assert.equal(seenPackets.at(-1)?.meta.estopOverrideApplied, true);
      assert.match(seenPackets.at(-1)?.packet.reason ?? "", /E-Stop/i);

      assert.deepEqual(callOrder, [
        "packet:fire:override=false",
        "estop:estop",
        "packet:estop:override=false",
        "packet:estop:override=true",
        "packet:estop:override=true",
      ]);

      // Explicit operator reset releases the latch cleanly.
      bridge.clearEstop();
      assert.equal(bridge.isEstopLatched(), false);
      assert.equal(bridge.getState().estopLatched, false);

      const postResetClear = bridge.ingestDigitalTwinPacket(
        '{"type":"clear","confidence":0,"standoff_cm":60}',
      );
      assert.equal(postResetClear?.type, "clear");
      assert.equal(seenPackets.at(-1)?.meta.estopOverrideApplied, false);
    } finally {
      await bridge.dispose();
    }
  });

  it("prioritizes estop ahead of buffered fire/clear packets arriving in the same serial chunk", async () => {
    const received: Array<{ packet: HardwarePacket; meta: HardwarePacketMeta }> = [];
    const estops: HardwarePacket[] = [];

    const chunk = [
      '{"type":"fire","confidence":0.92,"standoff_cm":30}',
      '{"type":"estop","reason":"UNO Q thermal cutoff"}',
      '{"type":"clear","confidence":0,"standoff_cm":90}',
      "",
    ].join("\n");

    const { serial } = createMockSerialProvider([chunk]);
    const bridge = createHardwareBridge({
      serialProvider: serial,
      onEstop(packet) {
        estops.push(packet);
      },
      onPacket(packet, meta) {
        received.push({ packet, meta });
      },
    });

    try {
      const ok = await bridge.connectSerial();
      assert.equal(ok, true);

      // Wait briefly for the mock stream chunk to be read and dispatched.
      await new Promise((resolve) => setTimeout(resolve, 25));

      assert.equal(estops.length, 1);
      assert.equal(estops[0].reason, "UNO Q thermal cutoff");
      assert.equal(received.length, 3);
      // E-Stop is processed first; fire & clear in the same chunk never bypass the latch.
      assert.equal(received[0].packet.type, "estop");
      assert.equal(received[0].meta.estopOverrideApplied, false);
      assert.equal(received[1].packet.type, "estop");
      assert.equal(received[1].meta.estopOverrideApplied, true);
      assert.equal(received[2].packet.type, "estop");
      assert.equal(received[2].meta.estopOverrideApplied, true);
      assert.equal(bridge.isEstopLatched(), true);
    } finally {
      await bridge.dispose();
    }
  });

  it("triggerEstop() latches immediately and forwards estop command to an active WebSocket bridge", async () => {
    const { factory, waitForSocket } = createMockWebSocketFactory();
    const estops: HardwarePacket[] = [];

    const bridge = createHardwareBridge({
      serialProvider: null,
      webSocketFactory: factory,
      connectTimeoutMs: 500,
      onEstop(packet) {
        estops.push(packet);
      },
    });

    try {
      const connectPromise = bridge.connectWebSocket("wss://bridge.local/pyrobot");
      const socket = await waitForSocket();
      socket.emitOpen();
      assert.equal(await connectPromise, true);
      assert.equal(bridge.getMode(), "websocket");
      assert.equal(bridge.isConnected(), true);

      await bridge.triggerEstop("Operator console abort");
      assert.equal(bridge.isEstopLatched(), true);
      assert.equal(estops.length, 1);
      assert.equal(estops[0].type, "estop");
      assert.equal(estops[0].reason, "Operator console abort");

      assert.equal(socket.sent.length, 1);
      const sentCmd = JSON.parse(socket.sent[0].trim()) as Record<string, unknown>;
      assert.equal(sentCmd.type, "estop");
      assert.equal(sentCmd.cmd, "estop");
      assert.equal(sentCmd.reason, "Operator console abort");

      // Closing the socket cleanly falls back to digital_twin while preserving E-Stop latch.
      socket.emitClose();
      assert.equal(bridge.getMode(), "digital_twin");
      assert.equal(bridge.isConnected(), false);
      assert.equal(bridge.isEstopLatched(), true);
    } finally {
      await bridge.dispose();
    }
  });
});

describe("createHardwareBridge graceful degradation in Node without navigator.serial", () => {
  it("4. detects missing navigator.serial and degrades cleanly to digital_twin mode", async () => {
    // Node does not implement Web Serial (`navigator.serial` is absent).
    assert.equal(isWebSerialSupported(), false);
    assert.equal(isWebSerialSupported({}), false);
    assert.equal(isWebSerialSupported({ serial: null }), false);
    assert.equal(isWebSerialSupported({ serial: {} }), false);
    assert.equal(isWebSerialSupported(null), false);

    const errors: HardwareBridgeError[] = [];
    const bridge = createHardwareBridge({
      onError(err) {
        errors.push(err);
      },
    });

    try {
      assert.equal(bridge.isWebSerialSupported(), false);
      assert.equal(bridge.getMode(), "digital_twin");
      assert.equal(bridge.isConnected(), false);

      const initial = bridge.getState();
      assert.equal(initial.mode, "digital_twin");
      assert.equal(initial.status, "disconnected");
      assert.equal(initial.connected, false);
      assert.equal(initial.webSerialSupported, false);
      assert.equal(initial.estopLatched, false);
      assert.match(initial.statusLabel, /Digital Twin/i);

      // Auto-connect degrades cleanly to "digital_twin" without throwing.
      const resolvedMode = await bridge.connect();
      assert.equal(resolvedMode, "digital_twin");
      assert.equal(bridge.getMode(), "digital_twin");
      assert.equal(bridge.isConnected(), false);

      // Explicit connectSerial() resolves false, records serial_unsupported, and stays in digital_twin.
      const serialConnected = await bridge.connectSerial();
      assert.equal(serialConnected, false);
      assert.equal(bridge.getMode(), "digital_twin");
      assert.equal(bridge.isConnected(), false);
      assert.equal(bridge.getState().status, "disconnected");
      assert.equal(errors.some((e) => e.code === "serial_unsupported"), true);

      // Outbound commands safely no-op (return false) in digital_twin mode.
      assert.equal(await bridge.sendCommand({ cmd: "ping" }), false);

      // Rejects insecure ws:// URLs cleanly and remains in digital_twin mode.
      assert.equal(validateCompanionWsUrl("ws://127.0.0.1:8765"), null);
      assert.equal(validateCompanionWsUrl("wss://user:pass@bridge.local/ws"), null);
      assert.equal(validateCompanionWsUrl("wss://bridge.local/ws"), "wss://bridge.local/ws");
      const wsConnected = await bridge.connectWebSocket("ws://127.0.0.1:8765");
      assert.equal(wsConnected, false);
      assert.equal(bridge.getMode(), "digital_twin");
      assert.equal(errors.some((e) => e.code === "ws_invalid_url"), true);

      // Malformed digital-twin packets increment drop counter without throwing.
      assert.equal(bridge.ingestDigitalTwinPacket("{corrupt"), null);
      assert.equal(bridge.getState().malformedPacketsDropped, 1);

      // Valid digital-twin telemetry continues working seamlessly.
      const packet = bridge.ingestDigitalTwinPacket(
        '{"type":"fire","confidence":1.4,"standoff_cm":3}',
      );
      assert.deepEqual(packet, {
        type: "fire",
        confidence: 1,
        standoff_cm: 5,
      });
      assert.equal(bridge.getState().packetsReceived, 1);
    } finally {
      await bridge.dispose();
    }

    // Post-dispose calls never throw and stay safely in digital_twin.
    assert.equal(await bridge.connect(), "digital_twin");
    assert.equal(await bridge.connectSerial(), false);
    assert.equal(bridge.ingestDigitalTwinPacket('{"type":"clear"}'), null);
  });

  it("5. clearEstop() transmits clear_estop command over connected WebSocket transport", async () => {
    const mockWs = createMockWebSocketFactory();
    const bridge = createHardwareBridge({
      serialProvider: null,
      webSocketFactory: mockWs.factory,
      connectTimeoutMs: 500,
    });

    try {
      const connectPromise = bridge.connectWebSocket("wss://bridge.local/ws");
      const socket = await mockWs.waitForSocket();
      socket.emitOpen();
      assert.equal(await connectPromise, true);

      await bridge.triggerEstop("Operator E-stop test");
      assert.equal(bridge.isEstopLatched(), true);
      assert.ok(
        socket.sent.some((raw) => {
          const parsed = JSON.parse(raw) as { type?: string; cmd?: string };
          return parsed.cmd === "estop" || parsed.type === "estop";
        }),
        "Expected triggerEstop() to transmit estop command over connected transport",
      );

      bridge.clearEstop();
      assert.equal(bridge.isEstopLatched(), false);
      // Allow async write queue microtask to flush to transport
      await new Promise((resolve) => setTimeout(resolve, 10));

      assert.ok(
        socket.sent.some((raw) => {
          const parsed = JSON.parse(raw) as { type?: string; cmd?: string };
          return parsed.type === "command" && parsed.cmd === "clear_estop";
        }),
        "Expected clearEstop() to transmit { type: 'command', cmd: 'clear_estop' } over connected transport",
      );
    } finally {
      await bridge.dispose();
    }
  });
});
