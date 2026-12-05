import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import WebSocket from "ws";
import { createPyroBackend } from "../server/index.mjs";

const ROOT_DIR = path.resolve(import.meta.dirname, "..");

interface PyroAlert {
  id: string;
  code?: string;
  level: "fire" | "deploy" | "clear" | "estop" | "info";
  title: string;
  detail: string;
  fireDetected: boolean;
  confidence: number | null;
  autonomous: boolean;
  timestamp: string;
}

interface EstopAck {
  engaged: boolean;
  latched: boolean;
  manualStop: boolean;
  status: string;
  reason: string | null;
  delivered: boolean;
  relayed: boolean;
  timestamp: string;
}

interface PyroTelemetry {
  status: string;
  fireActive: boolean;
  fireExtinguished: boolean | null;
  blanketLoaded: boolean | null;
  passiveDragReady?: boolean | null;
  deploying?: boolean;
  confidence: number | null;
  peakTempC: number | null;
  ambientTempC: number | null;
  standoffCm: number | null;
  xOffsetCm: number | null;
  deployProgress: number | null;
  ledBarOn: boolean | null;
  throttle: number | null;
  steer: number | null;
  inferenceMs: number | null;
  batteryPct: number | null;
  batteryV: number | null;
  wifiRssi: number | null;
  motorLeftPct: number | null;
  motorRightPct: number | null;
  detections: Array<Record<string, unknown>>;
  updatedAt: string | null;
}

interface PyroStateSnapshot {
  ok: boolean;
  roverConnected: boolean;
  lastSeenAt: string | number | null;
  simulationRunning: boolean;
  manualStop: boolean;
  manualStopReason: string | null;
  drive: { throttle: number; steer: number; speedLimit: number };
  actuators: { passiveDragReady: boolean; ledBarOn: boolean };
  vision: { mode: string; palette: string; sensitivity: string };
  telemetry: PyroTelemetry;
  camera: { connected: boolean; mime: string | null; frameSeq: number; fps: number };
  alerts: PyroAlert[];
}

function authHeaders(code: string, json = false): Record<string, string> {
  const headers: Record<string, string> = { "X-Pyro-Pairing-Code": code };
  if (json) {
    headers["Content-Type"] = "application/json";
  }
  return headers;
}

function operatorWsUrl(port: number, code: string): string {
  return `ws://127.0.0.1:${port}/ws?role=operator&code=${encodeURIComponent(code)}`;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, ms);
    timer.unref?.();
  });
}

async function closeWs(ws: WebSocket | null | undefined): Promise<void> {
  if (!ws || ws.readyState === WebSocket.CLOSED) return;
  await new Promise<void>((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve();
    };
    const timer = setTimeout(() => {
      try {
        ws.terminate();
      } catch {
        // ignore
      }
      finish();
    }, 300);
    timer.unref?.();
    ws.once("close", finish);
    try {
      if (ws.readyState === WebSocket.OPEN) {
        ws.close();
      } else {
        ws.terminate();
      }
    } catch {
      finish();
    }
  });
}

function waitForWsOpen(ws: WebSocket, timeoutMs = 4000): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`Timed out after ${timeoutMs}ms waiting for WebSocket open`));
    }, timeoutMs);
    timer.unref?.();
    ws.once("open", () => {
      clearTimeout(timer);
      resolve();
    });
    ws.once("error", (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });
}

function waitForWsCloseCode(ws: WebSocket, timeoutMs = 4000): Promise<number> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      ws.terminate();
      reject(new Error(`Timed out after ${timeoutMs}ms waiting for WebSocket close`));
    }, timeoutMs);
    timer.unref?.();
    ws.on("error", () => {
      // ignore transport error; wait for close event
    });
    ws.once("close", (code) => {
      clearTimeout(timer);
      resolve(code);
    });
  });
}

function expectWsRejected(
  ws: WebSocket,
  timeoutMs = 4000,
): Promise<{ statusCode?: number; closeCode?: number }> {
  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (result: { statusCode?: number; closeCode?: number }) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        ws.terminate();
      } catch {
        // ignore
      }
      resolve(result);
    };
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      ws.terminate();
      reject(new Error(`Timed out after ${timeoutMs}ms waiting for WebSocket rejection`));
    }, timeoutMs);
    timer.unref?.();
    ws.once("open", () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      ws.close();
      reject(new Error("Expected cross-origin WebSocket upgrade to be rejected, but it opened"));
    });
    ws.once("unexpected-response", (_req, res) => {
      finish({ statusCode: res.statusCode });
    });
    ws.once("error", () => {
      finish({});
    });
    ws.once("close", (closeCode) => {
      finish({ closeCode });
    });
  });
}

function waitForWsMessage(
  ws: WebSocket,
  predicate: (msg: Record<string, unknown>) => boolean,
  timeoutMs = 5000,
): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      ws.off("message", onMsg);
      reject(new Error(`Timed out after ${timeoutMs}ms waiting for WebSocket message`));
    }, timeoutMs);
    timer.unref?.();
    const onMsg = (raw: WebSocket.RawData) => {
      try {
        const parsed = JSON.parse(raw.toString("utf8")) as Record<string, unknown>;
        if (predicate(parsed)) {
          clearTimeout(timer);
          ws.off("message", onMsg);
          resolve(parsed);
        }
      } catch {
        // ignore non-json
      }
    };
    ws.on("message", onMsg);
  });
}

function assertValidAlert(alert: PyroAlert, expectedLevel?: PyroAlert["level"]): void {
  assert.equal(typeof alert.id, "string");
  assert.ok(alert.id.trim().length > 0, "Alert id must be non-empty");
  assert.ok(
    ["fire", "deploy", "clear", "estop", "info"].includes(alert.level),
    `Unexpected alert level: ${String(alert.level)}`,
  );
  if (expectedLevel) {
    assert.equal(alert.level, expectedLevel);
  }
  assert.equal(typeof alert.title, "string");
  assert.ok(alert.title.trim().length > 0, "Alert title must be non-empty");
  assert.equal(typeof alert.detail, "string");
  assert.equal(typeof alert.fireDetected, "boolean");
  assert.ok(
    alert.confidence === null || (typeof alert.confidence === "number" && Number.isFinite(alert.confidence)),
    `Invalid alert confidence: ${String(alert.confidence)}`,
  );
  assert.equal(typeof alert.autonomous, "boolean");
  assert.equal(typeof alert.timestamp, "string");
  assert.ok(Number.isFinite(Date.parse(alert.timestamp)), `Invalid ISO timestamp: ${alert.timestamp}`);
}

describe("Connect your Pyro — Autonomous Backend, Alerts, E-Stop & Security", () => {
  it("1. Main page links to connect.html and Connect UI focuses exclusively on live camera, fire alerts, and Emergency Stop", () => {
    const indexHtml = readFileSync(path.join(ROOT_DIR, "index.html"), "utf8");
    const connectHtml = readFileSync(path.join(ROOT_DIR, "connect.html"), "utf8");

    assert.match(
      indexHtml,
      /id=["']nav-connect-pyro["'][^>]*href=["']\.\/connect\.html["']|href=["']\.\/connect\.html["'][^>]*id=["']nav-connect-pyro["']/i,
    );
    assert.match(indexHtml, /Connect your Pyro/i);
    assert.match(indexHtml, /autonomous/i);
    assert.match(indexHtml, /20%/i);
    assert.match(indexHtml, /aegis-?drag/i);

    // Main-page demo must NOT have stations or supervisor role
    assert.doesNotMatch(indexHtml, /id=["']role-btn-supervisor["']/i);
    assert.doesNotMatch(indexHtml, /id=["']phone-zone-select["']/i);
    assert.match(indexHtml, /id=["']cmd-role-badge["'][^>]*>\s*Line chef\s*</i);
    assert.match(indexHtml, /id=["']btn-confirm-deploy["']/i);
    assert.match(indexHtml, /id=["']extinguished-check-card["']/i);
    assert.match(indexHtml, /id=["']cmd-estop-btn["']/i);

    // Minimal Connect page: live camera feed, fire status + live alerts, Emergency Stop, and collapsed Advanced
    assert.match(connectHtml, /id=["']camera-feed-img["']/i);
    assert.match(connectHtml, /id=["']sim-camera-host["']/i);
    assert.match(connectHtml, /id=["']camera-viewport["']/i);
    assert.match(connectHtml, /id=["']camera-fire-pill["']/i);
    assert.match(connectHtml, /id=["']fire-status-card["']/i);
    assert.match(connectHtml, /id=["']fire-status-headline["']/i);
    assert.match(connectHtml, /id=["']alerts-panel["']/i);
    assert.match(connectHtml, /id=["']alerts-list["']/i);
    assert.match(connectHtml, /id=["']alerts-count["']/i);
    assert.match(connectHtml, /id=["']estop-module["']/i);
    assert.match(connectHtml, /id=["']btn-connect-estop["']/i);
    assert.match(connectHtml, /id=["']btn-deck-estop["']/i);
    assert.match(connectHtml, /id=["']btn-clear-estop["']/i);
    assert.match(connectHtml, /id=["']estop-warning["']/i);
    assert.match(connectHtml, /id=["']mobile-safety-dock["']/i);
    assert.match(connectHtml, /id=["']btn-mobile-estop["']/i);
    assert.match(connectHtml, /id=["']step-backend["']/i);
    assert.match(connectHtml, /id=["']step-rover["']/i);
    assert.match(connectHtml, /id=["']step-camera["']/i);
    assert.match(connectHtml, /id=["']btn-sim-toggle["']/i);

    // Removed manual drive, chat, telemetry dial, and manual deploy buttons must not clutter connect.html
    assert.doesNotMatch(connectHtml, /id=["']rover-joystick["']/i);
    assert.doesNotMatch(connectHtml, /id=["']ai-chat-form["']/i);
    assert.doesNotMatch(connectHtml, /id=["']btn-deploy-blanket["']/i);
    assert.doesNotMatch(connectHtml, /id=["']btn-confirm-deploy-final["']/i);
    assert.doesNotMatch(connectHtml, /id=["']arm-side-svg["']/i);
    assert.doesNotMatch(connectHtml, /id=["']temp-gauge-arc["']/i);

    // #rover-cli-cmd and #pairing-code-input live inside collapsed #connect-advanced
    const advancedMatch = connectHtml.match(
      /<details[^>]*id=["']connect-advanced["'][^>]*>[\s\S]*?<\/details>/i,
    );
    assert.ok(advancedMatch, 'Expected <details id="connect-advanced"> in connect.html');
    assert.match(advancedMatch[0], /id=["']rover-cli-cmd["']/i);
    assert.match(advancedMatch[0], /id=["']pairing-code-input["']/i);
  });

  it("2. Enforces strict Origin allowlist (403) and 6-char pairing code auth (401 HTTP / 4401 WS)", async () => {
    const backend = createPyroBackend({ host: "127.0.0.1", port: 0 });
    const { port } = await backend.start();
    const code = backend.getPairingCode();
    const base = `http://127.0.0.1:${port}`;
    let validWs: WebSocket | null = null;

    try {
      // Default pairing code is strictly 6 uppercase hex characters
      assert.match(
        code,
        /^[0-9A-F]{6}$/,
        `Expected 6-char uppercase hex pairing code, got "${code}"`,
      );

      // Local pairing discovery on loopback returns the exact 6-char code
      const pairingRes = await fetch(`${base}/api/pairing`);
      assert.equal(pairingRes.status, 200);
      const pairingJson = (await pairingRes.json()) as { ok: boolean; pairingCode: string };
      assert.equal(pairingJson.ok, true);
      assert.equal(pairingJson.pairingCode, code);

      // Untrusted origins ALWAYS return 403 and NEVER send ACAO: * or reflect untrusted Origin
      const untrustedOrigins = [
        "https://evil.example",
        "http://evil.127.0.0.1.nip.io:4173",
        "http://127.0.0.1:9999",
      ];
      for (const badOrigin of untrustedOrigins) {
        for (const reqInit of [
          { path: "/api/state", init: { method: "GET", headers: { Origin: badOrigin } } },
          { path: "/api/status", init: { method: "GET", headers: { Origin: badOrigin } } },
          { path: "/api/alerts", init: { method: "GET", headers: { Origin: badOrigin } } },
          { path: "/api/command", init: { method: "OPTIONS", headers: { Origin: badOrigin } } },
          {
            path: "/api/command",
            init: {
              method: "POST",
              headers: { Origin: badOrigin, ...authHeaders(code, true) },
              body: JSON.stringify({ cmd: "stop" }),
            },
          },
          {
            path: "/api/sim/start",
            init: {
              method: "POST",
              headers: { Origin: badOrigin, ...authHeaders(code) },
            },
          },
        ]) {
          const res = await fetch(`${base}${reqInit.path}`, reqInit.init);
          assert.equal(
            res.status,
            403,
            `Expected 403 for untrusted Origin "${badOrigin}" on ${reqInit.init.method} ${reqInit.path}, got ${res.status}`,
          );
          const acao = res.headers.get("access-control-allow-origin");
          assert.notEqual(acao, "*", "Must never emit Access-Control-Allow-Origin: *");
          assert.notEqual(acao, badOrigin, `Must never reflect untrusted Origin ${badOrigin}`);
        }
      }

      // Allowed loopback origin succeeds, echoes exact origin, never wildcard, and sets Vary: Origin
      const localHealth = await fetch(`${base}/api/health`, {
        headers: { Origin: "http://127.0.0.1:4173" },
      });
      assert.equal(localHealth.status, 200);
      assert.equal(localHealth.headers.get("access-control-allow-origin"), "http://127.0.0.1:4173");
      assert.equal(localHealth.headers.get("vary"), "Origin");

      const localPreflight = await fetch(`${base}/api/command`, {
        method: "OPTIONS",
        headers: { Origin: "http://localhost:4173" },
      });
      assert.equal(localPreflight.status, 204);
      assert.equal(localPreflight.headers.get("access-control-allow-origin"), "http://localhost:4173");

      // Next.js local dashboard origins (localhost:3000 / 127.0.0.1:3000) are allowlisted by default
      for (const nextOrigin of ["http://localhost:3000", "http://127.0.0.1:3000"]) {
        const nextHealth = await fetch(`${base}/api/health`, {
          headers: { Origin: nextOrigin },
        });
        assert.equal(nextHealth.status, 200);
        assert.equal(nextHealth.headers.get("access-control-allow-origin"), nextOrigin);
      }

      // Cross-origin WebSocket upgrades are rejected before opening (even with valid pairing code)
      const evilWs = new WebSocket(operatorWsUrl(port, code), {
        headers: { Origin: "https://evil.example" },
      });
      const evilReject = await expectWsRejected(evilWs);
      if (evilReject.statusCode !== undefined) {
        assert.equal(evilReject.statusCode, 403);
      }

      // Missing or wrong pairing code on ALL protected HTTP endpoints returns 401
      const protectedEndpoints: Array<{ path: string; body?: string; contentType?: string }> = [
        { path: "/api/command", body: JSON.stringify({ cmd: "stop" }), contentType: "application/json" },
        { path: "/api/confirm-token", body: JSON.stringify({ action: "deploy_blanket" }), contentType: "application/json" },
        { path: "/api/chat", body: JSON.stringify({ text: "Unauthorized probe" }), contentType: "application/json" },
        { path: "/api/sim/start" },
        { path: "/api/simulator/start" },
        { path: "/api/sim/stop" },
        { path: "/api/simulator/stop" },
        { path: "/api/device/telemetry", body: JSON.stringify({ peakTempC: 90 }), contentType: "application/json" },
        { path: "/api/camera/frame", body: "fake-bytes", contentType: "image/jpeg" },
      ];

      const wrongCode = code === "AAAAAA" ? "BBBBBB" : "AAAAAA";
      for (const ep of protectedEndpoints) {
        const missingHeaders: Record<string, string> = ep.contentType
          ? { "Content-Type": ep.contentType }
          : {};
        const missingRes = await fetch(`${base}${ep.path}`, {
          method: "POST",
          headers: missingHeaders,
          body: ep.body,
        });
        assert.equal(
          missingRes.status,
          401,
          `Expected 401 for missing pairing code on POST ${ep.path}, got ${missingRes.status}`,
        );
        const missingJson = (await missingRes.json()) as { ok: boolean; pairingRequired?: boolean };
        assert.equal(missingJson.ok, false);
        assert.equal(missingJson.pairingRequired, true);

        const wrongRes = await fetch(`${base}${ep.path}`, {
          method: "POST",
          headers: {
            "X-Pyro-Pairing-Code": wrongCode,
            ...(ep.contentType ? { "Content-Type": ep.contentType } : {}),
          },
          body: ep.body,
        });
        assert.equal(
          wrongRes.status,
          401,
          `Expected 401 for wrong 6-char pairing code on POST ${ep.path}, got ${wrongRes.status}`,
        );

        const shortRes = await fetch(`${base}${ep.path}`, {
          method: "POST",
          headers: {
            "X-Pyro-Pairing-Code": code.slice(0, 5),
            ...(ep.contentType ? { "Content-Type": ep.contentType } : {}),
          },
          body: ep.body,
        });
        assert.equal(
          shortRes.status,
          401,
          `Expected 401 for 5-char truncated pairing code on POST ${ep.path}, got ${shortRes.status}`,
        );
      }

      // Case-insensitive valid 6-char pairing code is accepted
      const lowerCodeRes = await fetch(`${base}/api/command`, {
        method: "POST",
        headers: authHeaders(code.toLowerCase(), true),
        body: JSON.stringify({ cmd: "stop" }),
      });
      assert.equal(lowerCodeRes.status, 200);

      // WebSocket operator & rover roles without valid ?code= close with 4401
      for (const badWsUrl of [
        `ws://127.0.0.1:${port}/ws?role=operator`,
        `ws://127.0.0.1:${port}/ws?role=operator&code=${wrongCode}`,
        `ws://127.0.0.1:${port}/ws?role=rover`,
        `ws://127.0.0.1:${port}/ws?role=rover&code=${wrongCode}`,
      ]) {
        const ws = new WebSocket(badWsUrl);
        const closeCode = await waitForWsCloseCode(ws);
        assert.equal(closeCode, 4401, `Expected WS close code 4401 for ${badWsUrl}, got ${closeCode}`);
      }

      // Valid pairing code opens operator WS cleanly and delivers initial hello snapshot
      validWs = new WebSocket(operatorWsUrl(port, code));
      const helloPromise = waitForWsMessage(validWs, (m) => m.type === "hello");
      await waitForWsOpen(validWs);
      const helloMsg = await helloPromise;
      assert.ok(helloMsg.state && typeof helloMsg.state === "object");
    } finally {
      await closeWs(validWs);
      await backend.stop();
    }

    // Disabling exposeLocalPairing returns 403 on /api/pairing
    const lockedBackend = createPyroBackend({
      host: "127.0.0.1",
      port: 0,
      exposeLocalPairing: false,
    });
    const { port: lockedPort } = await lockedBackend.start();
    try {
      const hiddenPairing = await fetch(`http://127.0.0.1:${lockedPort}/api/pairing`);
      assert.equal(hiddenPairing.status, 403);
    } finally {
      await lockedBackend.stop();
    }
  });

  it("3. Autonomously triggers passive AEGIS-DRAG floor-drag smothering on pan fire (>35% confidence) without human confirmation token or arm servos", async () => {
    const backend = createPyroBackend({ host: "127.0.0.1", port: 0, deadmanTimeoutMs: 400 });
    const { port } = await backend.start();
    const code = backend.getPairingCode();
    const base = `http://127.0.0.1:${port}`;
    const ws = new WebSocket(operatorWsUrl(port, code));

    const telemetryTrace: PyroTelemetry[] = [];
    const onMessage = (raw: WebSocket.RawData) => {
      try {
        const parsed = JSON.parse(raw.toString("utf8")) as {
          type?: string;
          telemetry?: PyroTelemetry;
        };
        if (parsed.type === "telemetry" && parsed.telemetry) {
          telemetryTrace.push(parsed.telemetry);
        }
      } catch {
        // ignore
      }
    };

    try {
      await waitForWsOpen(ws);
      ws.on("message", onMessage);

      // Start simulator with active pan fire; NEVER request /api/confirm-token or send deploy_blanket
      const simStart = await fetch(`${base}/api/sim/start`, {
        method: "POST",
        headers: authHeaders(code),
      });
      assert.equal(simStart.status, 200);

      // Confirm initial active pan fire (>35% confidence, AEGIS-DRAG ready, deployProgress 0) + live camera frame
      const [frameMsg, initialFireMsg] = await Promise.all([
        waitForWsMessage(ws, (m) => m.type === "camera_frame" && typeof m.data === "string"),
        waitForWsMessage(
          ws,
          (m) => {
            if (m.type !== "telemetry") return false;
            const t = m.telemetry as PyroTelemetry;
            return (
              t.fireActive === true &&
              typeof t.confidence === "number" &&
              t.confidence > 35 &&
              t.blanketLoaded === true
            );
          },
          4000,
        ),
      ]);
      assert.ok(String(frameMsg.data).length > 200, "Expected non-empty base64 camera frame");
      const initTel = initialFireMsg.telemetry as PyroTelemetry;
      assert.ok((initTel.confidence ?? 0) > 35, `Expected fire confidence > 35, got ${initTel.confidence}`);
      assert.ok((initTel.peakTempC ?? 0) > 400, `Expected peakTempC > 400, got ${initTel.peakTempC}`);
      assert.equal(initTel.deployProgress, 0);
      assert.equal(initTel.passiveDragReady, true);

      // Snapshot REST endpoint also serves latest frame with nosniff + allowlisted image MIME
      const snapRes = await fetch(`${base}/api/camera/frame`, { headers: authHeaders(code) });
      assert.equal(snapRes.status, 200);
      assert.equal(snapRes.headers.get("x-content-type-options"), "nosniff");
      assert.ok((await snapRes.arrayBuffer()).byteLength > 200);

      // Without ANY human action, Pyro autonomously initiates passive AEGIS-DRAG floor-drag pass (0 -> 1)
      const midPassMsg = await waitForWsMessage(
        ws,
        (m) => {
          if (m.type !== "telemetry") return false;
          const t = m.telemetry as PyroTelemetry;
          return (
            t.status === "deploying" &&
            typeof t.deployProgress === "number" &&
            t.deployProgress > 0 &&
            t.deployProgress < 1
          );
        },
        6000,
      );
      const midTel = midPassMsg.telemetry as PyroTelemetry;
      assert.equal(midTel.deploying, true);
      assert.ok((midTel.deployProgress ?? 0) > 0 && (midTel.deployProgress ?? 1) < 1);

      // Wait for autonomous AEGIS-DRAG pass to finish and extinguish the fire
      const smotheredMsg = await waitForWsMessage(
        ws,
        (m) => {
          if (m.type !== "telemetry") return false;
          const t = m.telemetry as PyroTelemetry;
          return (
            t.deployProgress === 1 &&
            t.blanketLoaded === false &&
            t.fireActive === false
          );
        },
        7000,
      );
      const finalTel = smotheredMsg.telemetry as PyroTelemetry;
      assert.equal(finalTel.deployProgress, 1);
      assert.equal(finalTel.blanketLoaded, false);
      assert.equal(finalTel.passiveDragReady, false);
      assert.equal(finalTel.fireActive, false);
      assert.equal(finalTel.fireExtinguished, true);
      assert.equal(finalTel.status, "fire_smothered");
      assert.ok(
        (finalTel.confidence ?? 100) < 20,
        `Expected confidence to drop after extinguishing fire, got ${finalTel.confidence}`,
      );

      // Verify deployProgress advanced monotonically from 0 -> ... -> 1 across recorded telemetry
      const progressSamples = telemetryTrace
        .map((t) => t.deployProgress)
        .filter((v): v is number => typeof v === "number");
      assert.ok(progressSamples.length >= 4, "Expected multiple deployProgress samples");
      assert.equal(progressSamples[0], 0);
      assert.equal(progressSamples[progressSamples.length - 1], 1);
      for (let i = 1; i < progressSamples.length; i++) {
        assert.ok(
          progressSamples[i] >= progressSamples[i - 1],
          `Expected monotonic deployProgress, saw ${progressSamples[i - 1]} -> ${progressSamples[i]}`,
        );
      }

      // Verify GET /api/state reflects the completed autonomous passive AEGIS-DRAG smother state
      const stateRes = await fetch(`${base}/api/state`, { headers: authHeaders(code) });
      assert.equal(stateRes.status, 200);
      const state = (await stateRes.json()) as PyroStateSnapshot;
      assert.equal(state.telemetry.deployProgress, 1);
      assert.equal(state.telemetry.passiveDragReady, false);
      assert.equal(state.actuators.passiveDragReady, false);
      assert.equal(state.telemetry.fireActive, false);
      assert.equal(state.telemetry.fireExtinguished, true);
      assert.equal(state.telemetry.blanketLoaded, false);
      assert.equal(state.telemetry.status, "fire_smothered");

      // Reload/reset passive drag returns to calm ready state, and direct deploy_blanket needs no confirmation token
      const reloadRes = await fetch(`${base}/api/command`, {
        method: "POST",
        headers: authHeaders(code, true),
        body: JSON.stringify({ cmd: "reload_blanket" }),
      });
      assert.equal(reloadRes.status, 200);

      const reloadedTel = await waitForWsMessage(
        ws,
        (m) => {
          if (m.type !== "telemetry") return false;
          const t = m.telemetry as PyroTelemetry;
          return t.blanketLoaded === true && t.passiveDragReady === true && t.deployProgress === 0;
        },
        3000,
      );
      assert.equal((reloadedTel.telemetry as PyroTelemetry).fireActive, false);

      const directDeploy = await fetch(`${base}/api/command`, {
        method: "POST",
        headers: authHeaders(code, true),
        body: JSON.stringify({ cmd: "deploy_blanket" }),
      });
      assert.equal(
        directDeploy.status,
        200,
        "Direct deploy_blanket must succeed without requiring a human confirmation token",
      );
    } finally {
      ws.off("message", onMessage);
      await closeWs(ws);
      await backend.stop();
    }
  });

  it("4. Stores structured alert messages (fire, deploy, clear, estop) in GET /api/state and broadcasts them live over WebSocket", async () => {
    const backend = createPyroBackend({ host: "127.0.0.1", port: 0 });
    const { port } = await backend.start();
    const code = backend.getPairingCode();
    const base = `http://127.0.0.1:${port}`;
    const ws = new WebSocket(operatorWsUrl(port, code));
    let lateWs: WebSocket | null = null;

    const liveAlerts: PyroAlert[] = [];
    const onMessage = (raw: WebSocket.RawData) => {
      try {
        const parsed = JSON.parse(raw.toString("utf8")) as {
          type?: string;
          alert?: PyroAlert;
        };
        if (parsed.type === "alert" && parsed.alert) {
          liveAlerts.push(parsed.alert);
        }
      } catch {
        // ignore
      }
    };

    try {
      await waitForWsOpen(ws);
      ws.on("message", onMessage);

      // Register listeners before sim start so no early fire alert is missed
      const fireAlertPromise = waitForWsMessage(
        ws,
        (m) => m.type === "alert" && (m.alert as PyroAlert | undefined)?.level === "fire",
        4000,
      );
      const deployAlertPromise = waitForWsMessage(
        ws,
        (m) => m.type === "alert" && (m.alert as PyroAlert | undefined)?.level === "deploy",
        6000,
      );
      const clearAlertPromise = waitForWsMessage(
        ws,
        (m) => m.type === "alert" && (m.alert as PyroAlert | undefined)?.level === "clear",
        9000,
      );

      assert.equal(
        (await fetch(`${base}/api/sim/start`, { method: "POST", headers: authHeaders(code) })).status,
        200,
      );

      const [fireMsg, deployMsg, clearMsg] = await Promise.all([
        fireAlertPromise,
        deployAlertPromise,
        clearAlertPromise,
      ]);

      const fireAlert = fireMsg.alert as PyroAlert;
      const deployAlert = deployMsg.alert as PyroAlert;
      const clearAlert = clearMsg.alert as PyroAlert;

      assertValidAlert(fireAlert, "fire");
      assert.equal(fireAlert.fireDetected, true);
      assert.ok((fireAlert.confidence ?? 0) > 80);

      assertValidAlert(deployAlert, "deploy");
      assert.equal(deployAlert.autonomous, true);

      assertValidAlert(clearAlert, "clear");
      assert.equal(clearAlert.fireDetected, false);

      // Trigger Emergency Stop and confirm live structured estop alert
      const estopAlertPromise = waitForWsMessage(
        ws,
        (m) => m.type === "alert" && (m.alert as PyroAlert | undefined)?.level === "estop",
        4000,
      );
      const estopRes = await fetch(`${base}/api/command`, {
        method: "POST",
        headers: authHeaders(code, true),
        body: JSON.stringify({ cmd: "estop", engaged: true, reason: "Alert broadcast test" }),
      });
      assert.equal(estopRes.status, 200);
      const estopAlert = (await estopAlertPromise).alert as PyroAlert;
      assertValidAlert(estopAlert, "estop");

      // Verify GET /api/state stores all structured alerts matching the live WS broadcast IDs
      const stateRes = await fetch(`${base}/api/state`, { headers: authHeaders(code) });
      assert.equal(stateRes.status, 200);
      const state = (await stateRes.json()) as PyroStateSnapshot;
      assert.ok(Array.isArray(state.alerts), "Expected GET /api/state to include alerts array");
      for (const stored of state.alerts) {
        assertValidAlert(stored);
      }

      const storedByLevel = new Map(state.alerts.map((a) => [a.level, a]));
      for (const expected of [fireAlert, deployAlert, clearAlert, estopAlert]) {
        assert.ok(
          storedByLevel.has(expected.level),
          `Expected GET /api/state alerts to contain level "${expected.level}"`,
        );
        assert.ok(
          state.alerts.some((a) => a.id === expected.id && a.level === expected.level),
          `Expected GET /api/state alerts to contain broadcast alert id=${expected.id} (${expected.level})`,
        );
      }

      // GET /api/alerts returns the same persisted alerts
      const alertsRes = await fetch(`${base}/api/alerts`, { headers: authHeaders(code) });
      assert.equal(alertsRes.status, 200);
      const alertsBody = (await alertsRes.json()) as { ok: boolean; alerts: PyroAlert[] };
      assert.equal(alertsBody.ok, true);
      for (const level of ["fire", "deploy", "clear", "estop"] as const) {
        assert.ok(
          alertsBody.alerts.some((a) => a.level === level),
          `Expected GET /api/alerts to include level "${level}"`,
        );
      }

      // Live WS captured all four required alert levels
      for (const level of ["fire", "deploy", "clear", "estop"] as const) {
        assert.ok(
          liveAlerts.some((a) => a.level === level),
          `Expected live WS alerts to include level "${level}"`,
        );
      }

      // Late-joining operator WS receives persisted alerts immediately in its initial hello snapshot
      lateWs = new WebSocket(operatorWsUrl(port, code));
      const lateHelloPromise = waitForWsMessage(lateWs, (m) => m.type === "hello");
      await waitForWsOpen(lateWs);
      const lateHello = await lateHelloPromise;
      const lateAlerts = (lateHello.alerts as PyroAlert[]) ?? [];
      for (const level of ["fire", "deploy", "clear", "estop"] as const) {
        assert.ok(
          lateAlerts.some((a) => a.level === level),
          `Expected late-joining operator WS hello.alerts to include level "${level}"`,
        );
      }
    } finally {
      ws.off("message", onMessage);
      await closeWs(lateWs);
      await closeWs(ws);
      await backend.stop();
    }
  });

  it("5. Emergency Stop immediately halts/locks out autonomous deployment with estopAck, and clearing E-stop restores ready state cleanly", async () => {
    const backend = createPyroBackend({ host: "127.0.0.1", port: 0 });
    const { port } = await backend.start();
    const code = backend.getPairingCode();
    const base = `http://127.0.0.1:${port}`;
    const ws = new WebSocket(operatorWsUrl(port, code));

    try {
      await waitForWsOpen(ws);

      // Start simulator with active pan fire (>80% confidence)
      assert.equal(
        (await fetch(`${base}/api/sim/start`, { method: "POST", headers: authHeaders(code) })).status,
        200,
      );

      // Confirm active fire before autonomous hold completes
      await waitForWsMessage(
        ws,
        (m) => {
          if (m.type !== "telemetry") return false;
          const t = m.telemetry as PyroTelemetry;
          return t.fireActive === true && (t.confidence ?? 0) > 80 && t.deployProgress === 0;
        },
        4000,
      );

      // Part A: Engage Emergency Stop BEFORE autonomous deployment triggers -> must lock out deployment & confirm estopAck
      const wsEstopAckPromise = waitForWsMessage(
        ws,
        (m) => m.type === "estop_ack" && m.engaged === true,
        4000,
      );
      const estopHttpRes = await fetch(`${base}/api/command`, {
        method: "POST",
        headers: authHeaders(code, true),
        body: JSON.stringify({ cmd: "estop", engaged: true, reason: "Pre-deploy autonomous lockout" }),
      });
      assert.equal(estopHttpRes.status, 200);
      const estopHttpBody = (await estopHttpRes.json()) as {
        ok: boolean;
        delivered: boolean;
        engaged: boolean;
        manualStop: boolean;
        relayed: boolean;
        estopAck: EstopAck;
      };
      assert.equal(estopHttpBody.ok, true);
      assert.equal(estopHttpBody.delivered, true);
      assert.equal(estopHttpBody.engaged, true);
      assert.equal(estopHttpBody.manualStop, true);
      assert.equal(estopHttpBody.relayed, true);
      assert.ok(estopHttpBody.estopAck, "Expected estopAck object in HTTP response");
      assert.equal(estopHttpBody.estopAck.engaged, true);
      assert.equal(estopHttpBody.estopAck.latched, true);
      assert.equal(estopHttpBody.estopAck.manualStop, true);
      assert.equal(estopHttpBody.estopAck.delivered, true);
      assert.equal(estopHttpBody.estopAck.relayed, true);
      assert.equal(estopHttpBody.estopAck.status, "estop_latched");
      assert.ok(Number.isFinite(Date.parse(estopHttpBody.estopAck.timestamp)));

      const wsEstopAck = await wsEstopAckPromise;
      const broadcastAck = wsEstopAck.estopAck as EstopAck;
      assert.equal(broadcastAck.engaged, true);
      assert.equal(broadcastAck.delivered, true);
      assert.equal(broadcastAck.relayed, true);

      // Manual drive & deploy commands must be rejected while E-stop is latched
      const blockedDrive = await fetch(`${base}/api/command`, {
        method: "POST",
        headers: authHeaders(code, true),
        body: JSON.stringify({ cmd: "drive", throttle: 1, steer: 0 }),
      });
      assert.equal(blockedDrive.status, 400);

      const blockedDeploy = await fetch(`${base}/api/command`, {
        method: "POST",
        headers: authHeaders(code, true),
        body: JSON.stringify({ cmd: "deploy_blanket" }),
      });
      assert.equal(blockedDeploy.status, 400);

      // Wait longer than the 1800ms autonomous hold window — Pyro MUST NOT deploy while E-stop is latched
      await sleep(2000);
      const lockedState = (await (
        await fetch(`${base}/api/state`, { headers: authHeaders(code) })
      ).json()) as PyroStateSnapshot;
      assert.equal(lockedState.manualStop, true);
      assert.equal(lockedState.telemetry.status, "estop_latched");
      assert.equal(lockedState.telemetry.deployProgress, 0);
      assert.equal(lockedState.telemetry.blanketLoaded, true);
      assert.equal(lockedState.telemetry.deploying, false);

      // Part B: Clear E-stop via WS -> autonomous deployment resumes -> engage E-stop MID-PASS to halt immediately
      const clearAckPromise = waitForWsMessage(
        ws,
        (m) => m.type === "command_ack" && m.cmd === "estop" && m.engaged === false,
        4000,
      );
      const wsClearEstopAckPromise = waitForWsMessage(
        ws,
        (m) => m.type === "estop_ack" && m.engaged === false,
        4000,
      );
      ws.send(JSON.stringify({ type: "command", cmd: "estop", engaged: false }));

      const [clearCmdAck, wsClearAck] = await Promise.all([clearAckPromise, wsClearEstopAckPromise]);
      assert.equal(clearCmdAck.ok, true);
      assert.equal(clearCmdAck.delivered, true);
      assert.equal((clearCmdAck.estopAck as EstopAck).engaged, false);
      assert.equal((wsClearAck.estopAck as EstopAck).latched, false);

      // Wait for autonomous passive drag pass to start advancing
      await waitForWsMessage(
        ws,
        (m) => {
          if (m.type !== "telemetry") return false;
          const t = m.telemetry as PyroTelemetry;
          return (
            t.deploying === true &&
            typeof t.deployProgress === "number" &&
            t.deployProgress > 0.05 &&
            t.deployProgress < 0.72
          );
        },
        6000,
      );

      // Halt mid-pass over WS and verify immediate estopAck
      const midHaltAckPromise = waitForWsMessage(
        ws,
        (m) => m.type === "command_ack" && m.cmd === "estop" && m.engaged === true,
        4000,
      );
      ws.send(
        JSON.stringify({
          type: "command",
          cmd: "estop",
          engaged: true,
          reason: "Mid-pass emergency halt",
        }),
      );
      const midHaltAck = await midHaltAckPromise;
      assert.equal(midHaltAck.ok, true);
      assert.equal(midHaltAck.delivered, true);
      assert.equal((midHaltAck.estopAck as EstopAck).engaged, true);
      assert.equal((midHaltAck.estopAck as EstopAck).relayed, true);

      // Allow one telemetry tick for rover to settle its halted snapshot, then verify pass stays frozen
      await sleep(160);
      const haltedSnapshot = (await (
        await fetch(`${base}/api/state`, { headers: authHeaders(code) })
      ).json()) as PyroStateSnapshot;
      assert.equal(haltedSnapshot.manualStop, true);
      assert.equal(haltedSnapshot.telemetry.status, "estop_latched");
      assert.equal(haltedSnapshot.telemetry.deploying, false);
      const frozenProgress = haltedSnapshot.telemetry.deployProgress ?? 0;
      assert.ok(frozenProgress > 0 && frozenProgress < 1, `Expected halted mid-pass progress, got ${frozenProgress}`);

      await sleep(550);
      const stillHaltedSnapshot = (await (
        await fetch(`${base}/api/state`, { headers: authHeaders(code) })
      ).json()) as PyroStateSnapshot;
      assert.equal(stillHaltedSnapshot.telemetry.deployProgress, frozenProgress);
      assert.equal(stillHaltedSnapshot.telemetry.blanketLoaded, true);

      // Clear E-stop via clear_estop + reload blanket -> cleanly restores ready all_clear state
      const clearRes = await fetch(`${base}/api/command`, {
        method: "POST",
        headers: authHeaders(code, true),
        body: JSON.stringify({ cmd: "clear_estop" }),
      });
      assert.equal(clearRes.status, 200);
      const clearBody = (await clearRes.json()) as {
        ok: boolean;
        manualStop: boolean;
        estopAck: EstopAck;
      };
      assert.equal(clearBody.ok, true);
      assert.equal(clearBody.manualStop, false);
      assert.equal(clearBody.estopAck.engaged, false);
      assert.equal(clearBody.estopAck.delivered, true);

      const reloadRes = await fetch(`${base}/api/command`, {
        method: "POST",
        headers: authHeaders(code, true),
        body: JSON.stringify({ cmd: "reload_blanket" }),
      });
      assert.equal(reloadRes.status, 200);

      await waitForWsMessage(
        ws,
        (m) => {
          if (m.type !== "telemetry") return false;
          const t = m.telemetry as PyroTelemetry;
          return t.status === "all_clear" && t.passiveDragReady === true && t.deployProgress === 0;
        },
        3000,
      );

      const readyState = (await (
        await fetch(`${base}/api/state`, { headers: authHeaders(code) })
      ).json()) as PyroStateSnapshot;
      assert.equal(readyState.manualStop, false);
      assert.equal(readyState.manualStopReason, null);
      assert.equal(readyState.telemetry.status, "all_clear");
      assert.equal(readyState.telemetry.passiveDragReady, true);
      assert.equal(readyState.telemetry.deployProgress, 0);
      assert.equal(readyState.telemetry.blanketLoaded, true);
      assert.equal(readyState.telemetry.fireActive, false);
    } finally {
      await closeWs(ws);
      await backend.stop();
    }
  });

  it("6. Dead-man drive watchdog auto-brakes motors after timeout without keepalive", async () => {
    const backend = createPyroBackend({ host: "127.0.0.1", port: 0, deadmanTimeoutMs: 260 });
    const { port } = await backend.start();
    const code = backend.getPairingCode();
    const base = `http://127.0.0.1:${port}`;
    const ws = new WebSocket(operatorWsUrl(port, code));

    try {
      await waitForWsOpen(ws);

      const simRes = await fetch(`${base}/api/sim/start`, {
        method: "POST",
        headers: authHeaders(code),
      });
      assert.equal(simRes.status, 200);

      // Put simulator into calm all_clear state so autonomous fire deploy does not interrupt drive testing
      assert.equal(
        (
          await fetch(`${base}/api/command`, {
            method: "POST",
            headers: authHeaders(code, true),
            body: JSON.stringify({ cmd: "reload_blanket" }),
          })
        ).status,
        200,
      );

      // Register brake listener before commanding drive so short watchdogs are never missed
      const brakePromise = waitForWsMessage(ws, (m) => m.type === "deadman_brake", 2000);
      const movingPromise = waitForWsMessage(
        ws,
        (m) =>
          m.type === "telemetry" &&
          ((m.telemetry as Record<string, number>).motorLeftPct ?? 0) > 40,
      );

      const driveRes = await fetch(`${base}/api/command`, {
        method: "POST",
        headers: authHeaders(code, true),
        body: JSON.stringify({ cmd: "drive", throttle: 1, steer: 0.2, speedLimit: 0.8 }),
      });
      assert.equal(driveRes.status, 200);

      const moving = await movingPromise;
      assert.ok(((moving.telemetry as Record<string, number>).motorLeftPct ?? 0) > 40);

      // Stop sending drive keepalives; expect dead-man auto-brake event & zeroed motors
      const brakeEvent = await brakePromise;
      assert.equal((brakeEvent.drive as Record<string, number>).throttle, 0);
      assert.equal((brakeEvent.drive as Record<string, number>).steer, 0);

      const stoppedTel = await waitForWsMessage(
        ws,
        (m) =>
          m.type === "telemetry" &&
          (m.telemetry as Record<string, number>).motorLeftPct === 0 &&
          (m.telemetry as Record<string, number>).motorRightPct === 0,
        2000,
      );
      assert.equal((stoppedTel.telemetry as Record<string, number>).motorLeftPct, 0);
      assert.equal((stoppedTel.telemetry as Record<string, number>).motorRightPct, 0);

      const status = (await (
        await fetch(`${base}/api/state`, { headers: authHeaders(code) })
      ).json()) as PyroStateSnapshot;
      assert.equal(status.drive.throttle, 0);
      assert.equal(status.drive.steer, 0);
    } finally {
      await closeWs(ws);
      await backend.stop();
    }
  });

  it("7. Switches RGB / Thermal (Ironbow, White hot, Arctic) / Detection modes and reflects live state in valid binary PNG frames & AI chat", async () => {
    const backend = createPyroBackend({ host: "127.0.0.1", port: 0, deadmanTimeoutMs: 400 });
    const { port } = await backend.start();
    const code = backend.getPairingCode();
    const base = `http://127.0.0.1:${port}`;
    const ws = new WebSocket(operatorWsUrl(port, code));

    const PNG_SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const parsePngFrame = (msg: Record<string, unknown>) => {
      const buf = Buffer.from(String(msg.data || ""), "base64");
      assert.ok(buf.length > 64, "Expected non-empty PNG buffer");
      assert.equal(buf.subarray(0, 8).compare(PNG_SIG), 0, "Expected valid 8-byte PNG signature");
      let offset = 8;
      let width = 0;
      let height = 0;
      const idatParts: Buffer[] = [];
      let meta: Record<string, unknown> | null = null;
      let sawIend = false;
      while (offset + 12 <= buf.length) {
        const len = buf.readUInt32BE(offset);
        const type = buf.subarray(offset + 4, offset + 8).toString("ascii");
        const chunkData = buf.subarray(offset + 8, offset + 8 + len);
        offset += 12 + len;
        if (type === "IHDR") {
          width = chunkData.readUInt32BE(0);
          height = chunkData.readUInt32BE(4);
        } else if (type === "IDAT") {
          idatParts.push(chunkData);
        } else if (type === "tEXt") {
          const nul = chunkData.indexOf(0);
          if (nul > 0 && chunkData.subarray(0, nul).toString("latin1") === "PyroMeta") {
            meta = JSON.parse(chunkData.subarray(nul + 1).toString("latin1")) as Record<string, unknown>;
          }
        } else if (type === "IEND") {
          sawIend = true;
          break;
        }
      }
      assert.ok(width > 0 && height > 0, "Expected valid PNG IHDR dimensions");
      assert.ok(idatParts.length > 0 && sawIend, "Expected valid IDAT and IEND chunks");
      const rawScanlines = zlib.inflateSync(Buffer.concat(idatParts));
      assert.equal(rawScanlines.length, height * (width * 3 + 1), "Expected valid inflated RGB scanlines");
      return { buf, width, height, meta, rawScanlines };
    };

    try {
      await waitForWsOpen(ws);

      assert.equal(
        (await fetch(`${base}/api/sim/start`, { method: "POST", headers: authHeaders(code) })).status,
        200,
      );

      // Initial detection frame is a genuine binary image/png with detection metadata
      const detMsg = await waitForWsMessage(
        ws,
        (m) => m.type === "camera_frame" && m.mime === "image/png" && typeof m.data === "string",
      );
      const detPng = parsePngFrame(detMsg);
      assert.equal(detPng.meta?.visionMode, "detection");
      assert.equal(detPng.meta?.mode, "DETECTION");

      // /api/camera/frame also serves image/png with exact PNG magic bytes
      const snapRes = await fetch(`${base}/api/camera/frame`, { headers: authHeaders(code) });
      assert.equal(snapRes.status, 200);
      assert.equal(snapRes.headers.get("content-type"), "image/png");
      const snapBuf = Buffer.from(await snapRes.arrayBuffer());
      assert.equal(snapBuf.subarray(0, 8).compare(PNG_SIG), 0);

      // Switch to RGB mode
      const rgbRes = await fetch(`${base}/api/command`, {
        method: "POST",
        headers: authHeaders(code, true),
        body: JSON.stringify({ cmd: "vision_mode", mode: "rgb" }),
      });
      assert.equal(rgbRes.status, 200);
      const rgbMsg = await waitForWsMessage(
        ws,
        (m) => m.type === "camera_frame" && m.mime === "image/png" && parsePngFrame(m).meta?.visionMode === "rgb",
      );
      const rgbPng = parsePngFrame(rgbMsg);
      assert.equal(rgbPng.meta?.mode, "RGB");
      assert.notEqual(rgbPng.buf.compare(detPng.buf), 0, "Expected RGB PNG pixels to differ from Detection PNG");

      // Switch to Thermal + cycle Ironbow, White hot, Arctic palettes
      assert.equal(
        (
          await fetch(`${base}/api/command`, {
            method: "POST",
            headers: authHeaders(code, true),
            body: JSON.stringify({ cmd: "vision_mode", mode: "thermal" }),
          })
        ).status,
        200,
      );
      const ironbowMsg = await waitForWsMessage(
        ws,
        (m) =>
          m.type === "camera_frame" &&
          m.mime === "image/png" &&
          parsePngFrame(m).meta?.mode === "THERMAL (IRONBOW)",
      );
      const ironbowPng = parsePngFrame(ironbowMsg);
      assert.ok(
        Array.isArray(ironbowPng.meta?.paletteStops) &&
          (ironbowPng.meta.paletteStops as string[]).includes("#3d0d5e"),
      );

      let prevBuf = ironbowPng.buf;
      for (const [palette, expectedLabel, expectedStop] of [
        ["white_hot", "THERMAL (WHITE HOT)", "#9ca4b0"],
        ["arctic", "THERMAL (ARCTIC)", "#1d7cb5"],
      ] as const) {
        const palRes = await fetch(`${base}/api/command`, {
          method: "POST",
          headers: authHeaders(code, true),
          body: JSON.stringify({ cmd: "thermal_palette", palette }),
        });
        assert.equal(palRes.status, 200);
        const palMsg = await waitForWsMessage(
          ws,
          (m) =>
            m.type === "camera_frame" &&
            m.mime === "image/png" &&
            parsePngFrame(m).meta?.mode === expectedLabel,
        );
        const palPng = parsePngFrame(palMsg);
        assert.ok(
          Array.isArray(palPng.meta?.paletteStops) &&
            (palPng.meta.paletteStops as string[]).includes(expectedStop),
          `Expected ${palette} palette stop ${expectedStop}`,
        );
        assert.notEqual(palPng.buf.compare(prevBuf), 0, `Expected distinct PNG bytes for ${palette}`);
        prevBuf = palPng.buf;
      }

      // On-car AI reply reflects thermal arctic mode and live telemetry
      const aiReplyPromise = waitForWsMessage(
        ws,
        (m) =>
          m.type === "chat_message" &&
          (m.message as Record<string, unknown>)?.sender === "rover_ai",
      );
      assert.equal(
        (
          await fetch(`${base}/api/chat`, {
            method: "POST",
            headers: authHeaders(code, true),
            body: JSON.stringify({ text: "Report thermal vision status" }),
          })
        ).status,
        200,
      );
      const aiReply = await aiReplyPromise;
      const aiText = String((aiReply.message as Record<string, unknown>).text || "");
      assert.match(aiText, /thermal \(arctic\)/i);
      assert.match(aiText, /°C/);
    } finally {
      await closeWs(ws);
      await backend.stop();
    }
  });

  it("8. Reports honest null telemetry before connect, latches hardware E-stop, clears state on disconnect, and shuts down cleanly with zero leaked handles", async () => {
    const backend = createPyroBackend({ host: "127.0.0.1", port: 0, wsPingIntervalMs: 5000 });
    const { port } = await backend.start();
    const code = backend.getPairingCode();
    const base = `http://127.0.0.1:${port}`;
    const ws = new WebSocket(operatorWsUrl(port, code));

    let mjpegAc: AbortController | null = null;
    let mjpegReader: ReadableStreamDefaultReader<Uint8Array> | null = null;

    try {
      await waitForWsOpen(ws);

      // WS JSON ping/pong keepalive
      const pongPromise = waitForWsMessage(ws, (m) => m.type === "pong" && m.t === 12345);
      ws.send(JSON.stringify({ type: "ping", t: 12345 }));
      assert.equal((await pongPromise).t, 12345);

      // Fresh backend before any rover connects returns strictly null for sensor fields
      const freshState = (await (
        await fetch(`${base}/api/state`, { headers: authHeaders(code) })
      ).json()) as PyroStateSnapshot;
      assert.equal(freshState.roverConnected, false);
      for (const field of [
        "peakTempC",
        "ambientTempC",
        "batteryPct",
        "batteryV",
        "wifiRssi",
        "standoffCm",
        "inferenceMs",
        "confidence",
      ] as const) {
        assert.strictEqual(
          freshState.telemetry[field],
          null,
          `Expected fresh telemetry.${field} to be null before any rover connects`,
        );
      }

      // confirm_extinguished is gated (400) and /api/camera/frame is 404 before rover connects
      assert.equal(
        (
          await fetch(`${base}/api/command`, {
            method: "POST",
            headers: authHeaders(code, true),
            body: JSON.stringify({ cmd: "confirm_extinguished", extinguished: true }),
          })
        ).status,
        400,
      );
      assert.equal(
        (await fetch(`${base}/api/camera/frame`, { headers: authHeaders(code) })).status,
        404,
      );

      // Stopping when already stopped succeeds cleanly
      const stopIdle = await fetch(`${base}/api/sim/stop`, {
        method: "POST",
        headers: authHeaders(code),
      });
      assert.equal(stopIdle.status, 200);
      assert.equal(((await stopIdle.json()) as { running: boolean }).running, false);

      // Repeated rapid start -> live frame -> stop -> idempotent stop cycles
      for (let cycle = 0; cycle < 3; cycle++) {
        assert.equal(
          (await fetch(`${base}/api/sim/start`, { method: "POST", headers: authHeaders(code) })).status,
          200,
        );
        const frame = await waitForWsMessage(
          ws,
          (m) => m.type === "camera_frame" && typeof m.data === "string",
        );
        assert.ok(String(frame.data).length > 200);

        if (cycle === 0) {
          // Before autonomous deploy occurs, confirm_extinguished is still gated (400)
          const preDeployExt = await fetch(`${base}/api/command`, {
            method: "POST",
            headers: authHeaders(code, true),
            body: JSON.stringify({ cmd: "confirm_extinguished", extinguished: true }),
          });
          assert.equal(preDeployExt.status, 400);
        }

        assert.equal(
          (await fetch(`${base}/api/sim/stop`, { method: "POST", headers: authHeaders(code) })).status,
          200,
        );

        // Stop clears /api/camera/frame (404) and records non-null lastSeenAt
        assert.equal(
          (await fetch(`${base}/api/camera/frame`, { headers: authHeaders(code) })).status,
          404,
        );
        const afterStop = (await (
          await fetch(`${base}/api/state`, { headers: authHeaders(code) })
        ).json()) as PyroStateSnapshot;
        assert.equal(afterStop.roverConnected, false);
        assert.equal(afterStop.simulationRunning, false);
        assert.equal(afterStop.camera.connected, false);
        assert.ok(
          typeof afterStop.lastSeenAt === "string" && afterStop.lastSeenAt.trim().length > 0,
          "Expected non-null ISO lastSeenAt after disconnect",
        );

        // Idempotent second stop
        assert.equal(
          (await fetch(`${base}/api/sim/stop`, { method: "POST", headers: authHeaders(code) })).status,
          200,
        );
      }

      // Clean UTF-8 JSON validation rejects non-object payloads
      assert.equal(
        (
          await fetch(`${base}/api/command`, {
            method: "POST",
            headers: authHeaders(code, true),
            body: "null",
          })
        ).status,
        400,
      );

      // HTTP /api/device/telemetry latches hardware E-stop and rejects unlatching via telemetry
      assert.equal(
        (
          await fetch(`${base}/api/device/telemetry`, {
            method: "POST",
            headers: authHeaders(code, true),
            body: JSON.stringify({ estop: true, reason: "Hardware bumper switch" }),
          })
        ).status,
        200,
      );
      await fetch(`${base}/api/device/telemetry`, {
        method: "POST",
        headers: authHeaders(code, true),
        body: JSON.stringify({ manualStop: false, peakTempC: 35, batteryPct: 84 }),
      });
      const latchedState = (await (
        await fetch(`${base}/api/state`, { headers: authHeaders(code) })
      ).json()) as PyroStateSnapshot;
      assert.equal(latchedState.manualStop, true);
      assert.equal(latchedState.telemetry.status, "estop_latched");

      // Open live simulator + MJPEG stream, then verify backend.stop() tears down ALL sockets/streams/timers cleanly
      assert.equal(
        (await fetch(`${base}/api/sim/start`, { method: "POST", headers: authHeaders(code) })).status,
        200,
      );
      await waitForWsMessage(ws, (m) => m.type === "camera_frame");

      mjpegAc = new AbortController();
      const streamRes = await fetch(`${base}/api/camera/stream`, {
        headers: authHeaders(code),
        signal: mjpegAc.signal,
      });
      assert.equal(streamRes.status, 200);
      assert.match(streamRes.headers.get("content-type") || "", /multipart\/x-mixed-replace/);
      mjpegReader = streamRes.body?.getReader() ?? null;
      assert.ok(mjpegReader);
      const firstChunk = await mjpegReader.read();
      assert.ok(firstChunk.value && firstChunk.value.length > 0);
      assert.match(Buffer.from(firstChunk.value).toString("utf8"), /--pyroframe/);

      const wsClosedPromise = waitForWsCloseCode(ws, 2000);
      const stopStartedAt = Date.now();
      await backend.stop();
      const stopElapsedMs = Date.now() - stopStartedAt;
      assert.ok(stopElapsedMs < 2000, `Expected prompt clean server shutdown, took ${stopElapsedMs}ms`);

      await wsClosedPromise;
      assert.equal(ws.readyState, WebSocket.CLOSED);

      // Listening port must be completely released after shutdown
      await assert.rejects(
        () => fetch(`${base}/api/health`),
        "Expected fetch to fail after backend.stop() released the port",
      );
    } finally {
      mjpegAc?.abort();
      if (mjpegReader) {
        await mjpegReader.cancel().catch(() => {});
      }
      await closeWs(ws);
      await backend.stop();
    }
  });

  it("9. Enforces drive speedLimit & safe NaN fallback, preserves clear_estop WS command_ack, and ingests UNO Q string-alert packets", async () => {
    const backend = createPyroBackend({ host: "0.0.0.0", port: 0, deadmanTimeoutMs: 500 });
    const { port } = await backend.start();
    const code = backend.getPairingCode();
    const base = `http://127.0.0.1:${port}`;
    const ws = new WebSocket(operatorWsUrl(port, code));
    let roverWs: WebSocket | null = null;

    try {
      await waitForWsOpen(ws);

      // Start simulator on a 0.0.0.0-bound backend (verifies loopback wsUrl normalization)
      const simRes = await fetch(`${base}/api/sim/start`, {
        method: "POST",
        headers: authHeaders(code),
      });
      assert.equal(simRes.status, 200);

      // Move to calm state before drive mixer tests
      assert.equal(
        (
          await fetch(`${base}/api/command`, {
            method: "POST",
            headers: authHeaders(code, true),
            body: JSON.stringify({ cmd: "reload_blanket" }),
          })
        ).status,
        200,
      );

      // Full forward + full right turn with speedLimit 0.65 must NEVER exceed ±65% on either motor
      const turnTelPromise = waitForWsMessage(
        ws,
        (m) =>
          m.type === "telemetry" &&
          (m.telemetry as PyroTelemetry).motorLeftPct === 65 &&
          ((m.telemetry as PyroTelemetry).motorRightPct ?? 999) < 65,
        3000,
      );
      const turnRes = await fetch(`${base}/api/command`, {
        method: "POST",
        headers: authHeaders(code, true),
        body: JSON.stringify({ cmd: "drive", throttle: 1, steer: 1, speedLimit: 0.65 }),
      });
      assert.equal(turnRes.status, 200);
      const turnTel = (await turnTelPromise).telemetry as PyroTelemetry;
      assert.ok(Math.abs(turnTel.motorLeftPct ?? 0) <= 65);
      assert.ok(Math.abs(turnTel.motorRightPct ?? 0) <= 65);
      assert.ok((turnTel.motorLeftPct ?? 0) > (turnTel.motorRightPct ?? 0));

      // Non-numeric throttle/steer/speedLimit must safely default to 0 (stop), never -1 (full reverse)
      const badDriveRes = await fetch(`${base}/api/command`, {
        method: "POST",
        headers: authHeaders(code, true),
        body: JSON.stringify({ cmd: "drive", throttle: "invalid", steer: "bad", speedLimit: "oops" }),
      });
      assert.equal(badDriveRes.status, 200);
      const badDriveBody = (await badDriveRes.json()) as {
        drive: { throttle: number; steer: number; speedLimit: number };
      };
      assert.equal(badDriveBody.drive.throttle, 0);
      assert.equal(badDriveBody.drive.steer, 0);
      assert.equal(badDriveBody.drive.speedLimit, 0.65);

      // WS clear_estop must preserve cmd: "clear_estop", manualStop: false, and echo reqId in command_ack & confirm_token
      ws.send(JSON.stringify({ type: "command", cmd: "estop", engaged: true, reqId: "req-estop-1" }));
      const estopAckWithReq = await waitForWsMessage(
        ws,
        (m) => m.type === "command_ack" && m.cmd === "estop" && m.engaged === true,
      );
      assert.equal(estopAckWithReq.reqId, "req-estop-1");

      const clearAckPromise = waitForWsMessage(
        ws,
        (m) => m.type === "command_ack" && m.cmd === "clear_estop",
        3000,
      );
      ws.send(JSON.stringify({ type: "command", cmd: "clear_estop", reqId: "req-clear-2" }));
      const clearAck = await clearAckPromise;
      assert.equal(clearAck.ok, true);
      assert.equal(clearAck.manualStop, false);
      assert.equal(clearAck.engaged, false);
      assert.equal(clearAck.reqId, "req-clear-2");

      const tokenPromise = waitForWsMessage(
        ws,
        (m) => m.type === "confirm_token" && m.reqId === "req-tok-3",
        3000,
      );
      ws.send(JSON.stringify({ type: "request_confirm_token", action: "deploy_blanket", reqId: "req-tok-3" }));
      const tokenMsg = await tokenPromise;
      assert.equal(tokenMsg.ok, true);
      assert.equal(tokenMsg.reqId, "req-tok-3");

      // Stop simulator and connect a physical rover socket sending uno_q_client.py string-alert shape
      await fetch(`${base}/api/sim/stop`, { method: "POST", headers: authHeaders(code) });
      roverWs = new WebSocket(`ws://127.0.0.1:${port}/ws?role=rover&code=${encodeURIComponent(code)}`);
      await waitForWsOpen(roverWs);

      const unoAlertPromise = waitForWsMessage(
        ws,
        (m) => m.type === "alert" && (m.alert as PyroAlert | undefined)?.code === "fire_detected",
        3000,
      );
      roverWs.send(
        JSON.stringify({
          type: "alert",
          event: "fire_detected",
          alert: "fire_detected",
          severity: "critical",
          message: "UNO Q detected skillet fire at 91.5% confidence.",
          confidence: 91.5,
        }),
      );
      const unoAlert = (await unoAlertPromise).alert as PyroAlert;
      assert.equal(unoAlert.level, "fire");
      assert.equal(unoAlert.fireDetected, true);
      assert.match(unoAlert.detail, /91\.5% confidence/);

      const statusSnap = (await (
        await fetch(`${base}/api/state`, { headers: authHeaders(code) })
      ).json()) as PyroStateSnapshot & { roverInfo?: { isSimulator?: boolean } };
      assert.equal(statusSnap.roverInfo?.isSimulator, false);
    } finally {
      await closeWs(roverWs);
      await closeWs(ws);
      await backend.stop();
    }
  });

  it("10. Rejects invalid, empty, wrong-action, and replayed deploy_blanket confirmation tokens without relaying to rover", async () => {
    const backend = createPyroBackend({ host: "127.0.0.1", port: 0 });
    const { port } = await backend.start();
    const code = backend.getPairingCode();
    const base = `http://127.0.0.1:${port}`;
    const ws = new WebSocket(operatorWsUrl(port, code));
    const roverWs = new WebSocket(
      `ws://127.0.0.1:${port}/ws?role=rover&code=${encodeURIComponent(code)}`,
    );

    const relayedToRover: Array<Record<string, unknown>> = [];
    const onRoverMsg = (raw: WebSocket.RawData) => {
      try {
        const parsed = JSON.parse(raw.toString("utf8")) as Record<string, unknown>;
        if (parsed.type === "command") {
          relayedToRover.push(parsed);
        }
      } catch {
        // ignore
      }
    };

    try {
      await Promise.all([waitForWsOpen(ws), waitForWsOpen(roverWs)]);
      roverWs.on("message", onRoverMsg);
      roverWs.send(
        JSON.stringify({
          type: "hello",
          name: "PyroBot Token Test Rover",
          isSimulator: false,
        }),
      );
      roverWs.send(
        JSON.stringify({
          type: "telemetry",
          payload: { status: "fire_detected", fireActive: true, blanketLoaded: true, confidence: 92 },
        }),
      );
      await sleep(80);

      // 1. Forged / invalid token over HTTP must be rejected and never relayed
      const forgedHttp = await fetch(`${base}/api/command`, {
        method: "POST",
        headers: authHeaders(code, true),
        body: JSON.stringify({ cmd: "deploy_blanket", confirmationToken: "pyro.deploy_blanket.forged" }),
      });
      assert.equal(forgedHttp.status, 400);
      const forgedBody = (await forgedHttp.json()) as { ok: boolean; error?: string };
      assert.equal(forgedBody.ok, false);
      assert.match(forgedBody.error ?? "", /invalid|expired|already-used/i);

      // 2. Empty / whitespace token must be rejected
      const emptyHttp = await fetch(`${base}/api/command`, {
        method: "POST",
        headers: authHeaders(code, true),
        body: JSON.stringify({ cmd: "deploy_blanket", confirmationToken: "   " }),
      });
      assert.equal(emptyHttp.status, 400);
      const emptyBody = (await emptyHttp.json()) as { ok: boolean; error?: string };
      assert.equal(emptyBody.ok, false);

      // 3. Token issued for a different action must be rejected
      const wrongActionRes = await fetch(`${base}/api/confirm-token`, {
        method: "POST",
        headers: authHeaders(code, true),
        body: JSON.stringify({ action: "other_action" }),
      });
      assert.equal(wrongActionRes.status, 200);
      const wrongActionTok = ((await wrongActionRes.json()) as { token: string }).token;
      const mismatchHttp = await fetch(`${base}/api/command`, {
        method: "POST",
        headers: authHeaders(code, true),
        body: JSON.stringify({ cmd: "deploy_blanket", confirmationToken: wrongActionTok }),
      });
      assert.equal(mismatchHttp.status, 400);
      const mismatchBody = (await mismatchHttp.json()) as { ok: boolean; error?: string };
      assert.equal(mismatchBody.ok, false);
      assert.match(mismatchBody.error ?? "", /action mismatch/i);

      // 4. Forged token over WebSocket must be rejected via command_ack and never relayed
      const wsRejectPromise = waitForWsMessage(
        ws,
        (m) => m.type === "command_ack" && m.cmd === "deploy_blanket",
        3000,
      );
      ws.send(
        JSON.stringify({
          type: "command",
          cmd: "deploy_blanket",
          confirmationToken: "pyro.deploy_blanket.wsforged",
        }),
      );
      const wsReject = await wsRejectPromise;
      assert.equal(wsReject.ok, false);
      assert.match(String(wsReject.error ?? ""), /invalid|expired|already-used/i);

      await sleep(80);
      assert.equal(
        relayedToRover.filter((c) => c.cmd === "deploy_blanket").length,
        0,
        "Invalid/forged deploy_blanket tokens must never be relayed to the rover",
      );

      // 5. Valid single-use token succeeds once, and replaying the same token is rejected
      const validTokRes = await fetch(`${base}/api/confirm-token`, {
        method: "POST",
        headers: authHeaders(code, true),
        body: JSON.stringify({ action: "deploy_blanket" }),
      });
      assert.equal(validTokRes.status, 200);
      const validToken = ((await validTokRes.json()) as { token: string }).token;

      const validDeploy = await fetch(`${base}/api/command`, {
        method: "POST",
        headers: authHeaders(code, true),
        body: JSON.stringify({ cmd: "deploy_blanket", confirmationToken: validToken }),
      });
      assert.equal(validDeploy.status, 200);
      const validDeployBody = (await validDeploy.json()) as { ok: boolean; relayed: boolean };
      assert.equal(validDeployBody.ok, true);
      assert.equal(validDeployBody.relayed, true);

      // Immediate replay while deploying must be rejected
      const immediateReplay = await fetch(`${base}/api/command`, {
        method: "POST",
        headers: authHeaders(code, true),
        body: JSON.stringify({ cmd: "deploy_blanket", confirmationToken: validToken }),
      });
      assert.equal(immediateReplay.status, 400);
      assert.equal(((await immediateReplay.json()) as { ok: boolean }).ok, false);

      // Reload blanket and replay again -> still rejected and never relayed a second time
      assert.equal(
        (
          await fetch(`${base}/api/command`, {
            method: "POST",
            headers: authHeaders(code, true),
            body: JSON.stringify({ cmd: "reload_blanket" }),
          })
        ).status,
        200,
      );
      const postReloadReplay = await fetch(`${base}/api/command`, {
        method: "POST",
        headers: authHeaders(code, true),
        body: JSON.stringify({ cmd: "deploy_blanket", confirmationToken: validToken }),
      });
      assert.equal(postReloadReplay.status, 400);
      assert.equal(((await postReloadReplay.json()) as { ok: boolean }).ok, false);

      await sleep(80);
      assert.equal(
        relayedToRover.filter((c) => c.cmd === "deploy_blanket").length,
        1,
        "Only the single valid deploy_blanket token should be relayed to the rover",
      );
    } finally {
      roverWs.off("message", onRoverMsg);
      await closeWs(roverWs);
      await closeWs(ws);
      await backend.stop();
    }
  });

  it("11. Hardens backend against malformed Host (#56), camera MIME XSS & unauthed reads (#57), confidence inflation (#63), offline deploy latch (#65), 413 bodies (#66), legacy arm cmd, and fire_smothered preservation (#76)", async () => {
    const net = await import("node:net");
    const backend = createPyroBackend({ host: "127.0.0.1", port: 0 });
    const { port } = await backend.start();
    const code = backend.getPairingCode();
    const base = `http://127.0.0.1:${port}`;
    let roverWs: WebSocket | null = null;

    try {
      // #56: Malformed Host header on HTTP returns 400 without crashing server
      const badHostStatus = await new Promise<string>((resolve, reject) => {
        const sock = net.createConnection({ host: "127.0.0.1", port }, () => {
          sock.write("GET /api/health HTTP/1.1\r\nHost: bad host::invalid\r\nConnection: close\r\n\r\n");
        });
        let data = "";
        sock.on("data", (chunk) => {
          data += chunk.toString("utf8");
        });
        sock.on("end", () => resolve(data.split("\r\n")[0] || ""));
        sock.on("error", reject);
      });
      assert.match(badHostStatus, /^HTTP\/1\.1 400\b/);

      // #56: Malformed Host header on WS upgrade returns 400 cleanly without crashing
      const badUpgradeStatus = await new Promise<string>((resolve, reject) => {
        const sock = net.createConnection({ host: "127.0.0.1", port }, () => {
          sock.write(
            "GET /ws HTTP/1.1\r\nHost: bad host::invalid\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\nSec-WebSocket-Version: 13\r\n\r\n",
          );
        });
        let data = "";
        sock.on("data", (chunk) => {
          data += chunk.toString("utf8");
        });
        sock.on("end", () => resolve(data.split("\r\n")[0] || ""));
        sock.on("error", reject);
      });
      assert.match(badUpgradeStatus, /^HTTP\/1\.1 400\b/);

      // #57: Sensitive read endpoints require pairing token
      for (const readPath of ["/api/state", "/api/status", "/api/alerts", "/api/telemetry/history", "/api/camera/frame", "/api/camera/stream"]) {
        const unauthed = await fetch(`${base}${readPath}`);
        assert.equal(unauthed.status, 401, `Expected 401 for unauthenticated GET ${readPath}`);
      }

      // #57: Camera frame Content-Type is strictly allowlisted to image/jpeg|png|webp + nosniff (blocks text/html XSS)
      const xssFrameUpload = await fetch(`${base}/api/camera/frame`, {
        method: "POST",
        headers: { "X-Pyro-Pairing-Code": code, "Content-Type": "text/html" },
        body: "<script>alert(1)</script>",
      });
      assert.equal(xssFrameUpload.status, 200);
      const servedFrame = await fetch(`${base}/api/camera/frame`, { headers: authHeaders(code) });
      assert.equal(servedFrame.status, 200);
      assert.equal(servedFrame.headers.get("content-type"), "image/jpeg");
      assert.equal(servedFrame.headers.get("x-content-type-options"), "nosniff");

      // #63: Low percentage confidence like 0.85 stays 0.9% instead of inflating to 85%
      assert.equal(
        (
          await fetch(`${base}/api/device/telemetry`, {
            method: "POST",
            headers: authHeaders(code, true),
            body: JSON.stringify({ confidence: 0.85, fireActive: false }),
          })
        ).status,
        200,
      );
      const lowConfState = (await (
        await fetch(`${base}/api/state`, { headers: authHeaders(code) })
      ).json()) as PyroStateSnapshot;
      assert.equal(lowConfState.telemetry.confidence, 0.9);

      // #65: deploy_blanket with NO rover connected fails cleanly and does NOT latch deploying = true
      const offlineDeploy = await fetch(`${base}/api/command`, {
        method: "POST",
        headers: authHeaders(code, true),
        body: JSON.stringify({ cmd: "deploy_blanket" }),
      });
      assert.equal(offlineDeploy.status, 400);
      const afterOfflineDeploy = (await (
        await fetch(`${base}/api/state`, { headers: authHeaders(code) })
      ).json()) as PyroStateSnapshot;
      assert.equal(afterOfflineDeploy.telemetry.deploying, false);

      // Part 1: Legacy servo-arm command is rejected (zero arm motors)
      const legacyArm = await fetch(`${base}/api/command`, {
        method: "POST",
        headers: authHeaders(code, true),
        body: JSON.stringify({ cmd: "arm", angleDeg: 90 }),
      });
      assert.equal(legacyArm.status, 400);

      // #66: Oversized request body returns HTTP 413 Payload Too Large cleanly
      const oversized = await fetch(`${base}/api/command`, {
        method: "POST",
        headers: authHeaders(code, true),
        body: "x".repeat(2 * 1024 * 1024 + 128),
      });
      assert.equal(oversized.status, 413);

      // #76: confirm_extinguished sets fire_smothered and clear_estop preserves fire_smothered
      roverWs = new WebSocket(`ws://127.0.0.1:${port}/ws?role=rover&code=${encodeURIComponent(code)}`);
      await waitForWsOpen(roverWs);
      roverWs.send(
        JSON.stringify({
          type: "telemetry",
          payload: { status: "fire_smothered", fireActive: false, blanketLoaded: false, passiveDragReady: false },
        }),
      );
      await sleep(60);
      assert.equal(
        (
          await fetch(`${base}/api/command`, {
            method: "POST",
            headers: authHeaders(code, true),
            body: JSON.stringify({ cmd: "confirm_extinguished", extinguished: true }),
          })
        ).status,
        200,
      );
      assert.equal(
        (
          await fetch(`${base}/api/command`, {
            method: "POST",
            headers: authHeaders(code, true),
            body: JSON.stringify({ cmd: "estop", engaged: true, reason: "Post-smother check" }),
          })
        ).status,
        200,
      );
      assert.equal(
        (
          await fetch(`${base}/api/command`, {
            method: "POST",
            headers: authHeaders(code, true),
            body: JSON.stringify({ cmd: "clear_estop" }),
          })
        ).status,
        200,
      );
      const afterClear = (await (
        await fetch(`${base}/api/state`, { headers: authHeaders(code) })
      ).json()) as PyroStateSnapshot;
      assert.equal(afterClear.telemetry.status, "fire_smothered");
    } finally {
      await closeWs(roverWs);
      await backend.stop();
    }
  });
});

