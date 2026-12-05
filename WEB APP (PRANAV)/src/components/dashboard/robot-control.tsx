"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { OctagonX, Pause, Flame, RotateCcw, Plug, Unplug, Search, Radio, Cpu, ArrowUpRight, VideoOff, RefreshCw } from "lucide-react";
import { useRobot, statusLabel, type RobotAlert } from "@/lib/robot";
import { useDataMode } from "@/lib/data-mode";
import { getSavedUnoQUrl, getDefaultUnoQUrl, subscribeUnoQUrl, type UnoQLiveDetection } from "@/lib/uno-q-live";
import { ZeroLagCamera } from "@/components/dashboard/zero-lag-camera";
import { AnalogJoystick } from "@/components/dashboard/analog-joystick";
import { useDemoUser } from "@/lib/demo-user";
import { cn } from "@/lib/utils";

/**
 * Arduino UNO Q robot control (defaults to Live hardware mode; supports switching to Sample preview mode):
 * everyone: see the real camera feed, trigger E-STOP, pause drive motors, lay/reload the fire blanket, or open UNO Q AI Studio.
 * supervisor: clear an E-STOP or optionally connect via the Pyro Connect relay server.
 */
export function RobotControl() {
  const robot = useRobot();
  const { dataMode, setDataMode } = useDataMode();
  const { isSupervisor } = useDemoUser();
  const unoqUrl = useSyncExternalStore(subscribeUnoQUrl, getSavedUnoQUrl, () => "");
  const unoqBaseUrl = unoqUrl || getDefaultUnoQUrl();
  const [note, setNote] = useState<{ tone: "ok" | "err"; text: string } | null>(null);
  const [confirmDeploy, setConfirmDeploy] = useState(false);
  const t = robot.telemetry;
  const isSample = dataMode === "sample";
  const connected = robot.roverConnected;
  const blanketLaid = t.blanketLoaded === false;

  async function run(label: string, fn: () => Promise<{ ok: boolean; error?: string }>) {
    const r = await fn();
    setNote(r.ok ? { tone: "ok", text: label } : { tone: "err", text: r.error || "That didn't work." });
  }

  useEffect(() => {
    if (!note) return;
    const id = window.setTimeout(() => setNote(null), 4000);
    return () => window.clearTimeout(id);
  }, [note]);

  const battery = t.batteryPct != null ? `${Math.round(t.batteryPct)}% battery` : null;
  const blanket = blanketLaid ? "blanket used, reload it" : t.blanketLoaded ? "blanket loaded" : null;
  const arm = t.armAngleDeg != null ? `arm ${Math.round(t.armAngleDeg)}°` : null;
  const standoff =
    robot.standoffCm != null
      ? `standoff ~${(robot.standoffCm / 30.48).toFixed(1)} ft (${Math.round(robot.standoffCm)} cm)`
      : null;
  const confidence = t.fireActive && t.confidence != null ? `${t.confidence}% fire confidence` : null;
  const details = [confidence, standoff, battery, blanket, arm].filter(Boolean);

  return (
    <div className="mx-auto grid max-w-[1100px] gap-5 p-5 md:p-6 lg:grid-cols-[1.5fr_1fr]">
      <section aria-label="Camera and activity" className="flex flex-col gap-4">
        {isSample ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-ember/40 bg-ember-soft px-5 py-4 text-ink">
            <div>
              <p className="text-[15.5px] font-semibold">Sample preview mode</p>
              <p className="mt-0.5 text-[13.5px] text-ink-2">
                Showing sample camera preview. Switch to Live UNO Q for real hardware telemetry and controls.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setDataMode("live")}
                className="press h-9 rounded-xl bg-brand px-3.5 text-[13.5px] font-medium text-on-brand hover:brightness-105"
              >
                Switch to Live UNO Q
              </button>
              <Link
                href="/dashboard/uno-q"
                className="press inline-flex h-9 items-center gap-1 rounded-xl border border-line bg-surface px-3 text-[13.5px] font-medium text-ink hover:bg-ink/[0.05]"
              >
                UNO Q AI Studio <ArrowUpRight className="size-3.5" />
              </Link>
            </div>
          </div>
        ) : (
          /* Live Arduino UNO Q hardware status */
          <div
            className={cn(
              "flex flex-wrap items-center justify-between gap-2 rounded-2xl border px-5 py-4",
              t.fireActive ? "border-ember/40 bg-ember-soft text-ink" : "border-line bg-surface text-ink",
            )}
          >
            <p className="text-[16px] font-medium">
              {t.fireActive ? "Pyro sees a fire. " : ""}
              {connected ? statusLabel(t.status, robot.manualStop) : "Arduino UNO Q offline"}
              {details.length > 0 && (
                <span className="font-normal text-ink-2">{details.map((x) => ` · ${x}`).join("")}</span>
              )}
            </p>
            <span
              className={cn(
                "inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-[12px] font-medium",
                connected ? "bg-ok-soft text-ok" : "bg-line/60 text-ink-2",
              )}
            >
              <span className={cn("size-1.5 rounded-full", connected ? "bg-ok" : "bg-ink-3")} />
              {connected ? "UNO Q Live" : "UNO Q Offline"}
            </span>
          </div>
        )}

        <CameraPanel isSample={isSample} onSwitchLive={() => setDataMode("live")} unoqBaseUrl={unoqBaseUrl} />
        <AlertsPanel alerts={robot.alerts} isSample={isSample} />
      </section>

      <section aria-label="Controls" className="flex flex-col gap-3">
        {/* E-stop: anyone */}
        {robot.manualStop ? (
          <div className="rounded-2xl border border-estop/40 bg-alert-soft p-5">
            <p className="flex items-center gap-2 text-[16px] font-semibold text-alert">
              <OctagonX className="size-5" /> Pyro is stopped
            </p>
            <p className="mt-1 text-[14px] text-ink-2">Wheels and arm are locked until a supervisor clears it.</p>
            {isSupervisor ? (
              <button
                onClick={() => run("Pyro can move again", robot.clearEstop)}
                className="press mt-3 h-11 w-full rounded-xl border border-line bg-surface text-[15px] font-semibold text-ink hover:bg-ink/[0.05]"
              >
                Clear the stop
              </button>
            ) : (
              <p className="mt-3 text-[13.5px] font-medium text-ink">Ask a supervisor to clear the E-stop.</p>
            )}
          </div>
        ) : (
          <button
            onClick={() => {
              if (isSample) {
                setNote({ tone: "err", text: "Sample preview mode — switch to Live UNO Q to send hardware E-STOP." });
                return;
              }
              void run("Pyro is stopped", robot.estop);
            }}
            className="press flex h-24 w-full items-center justify-center gap-3 rounded-full bg-estop text-[22px] font-bold uppercase tracking-[0.06em] text-white shadow-[0_12px_32px_-10px_rgba(229,72,77,0.75),inset_0_1px_0_rgba(255,255,255,0.22)] hover:brightness-110"
          >
            <OctagonX className="size-8" strokeWidth={2.2} /> Stop Pyro
          </button>
        )}

        <AnalogJoystick
          baseUrl={unoqBaseUrl}
          online={connected && !isSample}
          locked={robot.manualStop}
          onEstop={() => void run("Pyro is stopped", robot.estop)}
          onDrive={
            robot.relayConnected
              ? (throttle, steer, speedLimit) => {
                  void robot.drive(throttle, steer, speedLimit);
                }
              : undefined
          }
          onStop={
            robot.relayConnected
              ? () => {
                  void robot.stopMotors();
                }
              : undefined
          }
        />

        {/* Fire blanket: always behind a confirm */}
        {!confirmDeploy ? (
          blanketLaid ? (
            <ActionButton
              icon={RotateCcw}
              label="Reload the fire blanket"
              sub="Stow the arm back to 0° after a fire"
              onClick={() => run("Blanket reloaded", robot.reloadBlanket)}
              disabled={robot.manualStop || !connected || isSample}
            />
          ) : (
            <ActionButton
              icon={Flame}
              label="Lay the fire blanket"
              sub="Small pan fires only. You'll confirm first."
              tone="ember"
              onClick={() => setConfirmDeploy(true)}
              disabled={robot.manualStop || t.deploying || !connected || isSample}
            />
          )
        ) : (
          <div role="alertdialog" aria-label="Confirm fire blanket" className="msg-in rounded-2xl border border-ember/40 bg-ember-soft p-4">
            <p className="text-[15px] font-semibold text-ink">Lay the fire blanket now?</p>
            <p className="mt-1 text-[13.5px] text-ink-2">Only for a small pan fire. Hands away from the pan.</p>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <button onClick={() => setConfirmDeploy(false)} className="press h-11 rounded-lg border border-line bg-surface text-[14px] font-medium">
                Cancel
              </button>
              <button
                onClick={() => {
                  setConfirmDeploy(false);
                  run("Laying the fire blanket", robot.deployBlanket);
                }}
                className="press h-11 rounded-lg bg-ember text-[14px] font-semibold text-on-ink"
              >
                Yes, lay it
              </button>
            </div>
          </div>
        )}
        {t.deploying && (
          <div className="h-1.5 overflow-hidden rounded-full bg-line">
            <div className="h-full rounded-full bg-ember transition-[width] duration-300" style={{ width: `${t.deployProgress ?? 0}%` }} />
          </div>
        )}

        <ActionButton
          icon={Pause}
          label="Pause Pyro"
          sub="Stops the drive wheels immediately on the Arduino UNO Q."
          onClick={() => run("Pyro paused", robot.stopMotors)}
          disabled={robot.manualStop || !connected || isSample}
        />

        {note && (
          <p role="status" className={cn("msg-in rounded-lg px-3 py-2 text-[13.5px]", note.tone === "ok" ? "bg-ok-soft text-ok" : "bg-alert-soft text-alert")}>
            {note.text}
          </p>
        )}

        {/* Direct Arduino UNO Q link & AI Studio */}
        <div className="mt-1 rounded-2xl border border-line bg-surface p-4">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2 text-[14.5px] font-semibold text-ink">
              <Cpu className="size-4 shrink-0" />
              <span>Arduino UNO Q</span>
            </div>
            <span
              className={cn(
                "shrink-0 rounded-full px-2 py-0.5 text-[12px] font-medium",
                isSample ? "bg-ember-soft text-ember" : connected ? "bg-ok-soft text-ok" : "bg-line/60 text-ink-2",
              )}
            >
              {isSample ? "Sample mode" : connected ? "UNO Q Live" : "UNO Q Offline"}
            </span>
          </div>
          <p className="mt-1.5 text-[13px] text-ink-2">
            {isSample
              ? "You're in Sample preview mode. Switch back to Live UNO Q to control hardware, or configure models in UNO Q AI Studio."
              : connected
                ? "Connected directly to live Arduino UNO Q hardware telemetry and camera."
                : "Configure your Arduino UNO Q URL or load Atharv's .onnx models in UNO Q AI Studio."}
          </p>
          {unoqUrl && (
            <p className="mt-1.5 truncate font-mono text-[12px] text-ink-3" title={unoqUrl}>
              {unoqUrl}
            </p>
          )}
          <div className="mt-3 flex flex-col gap-2">
            {isSample && (
              <button
                type="button"
                onClick={() => setDataMode("live")}
                className="press flex h-10 w-full items-center justify-center gap-1.5 rounded-xl bg-brand px-4 text-[14px] font-medium text-on-brand hover:brightness-105"
              >
                Switch to Live UNO Q
              </button>
            )}
            <Link
              href="/dashboard/uno-q"
              className={cn(
                "press flex h-11 w-full items-center justify-center gap-1.5 px-4 text-[14px]",
                isSample
                  ? "obsidian-pill rounded-full font-medium text-ink"
                  : "ios-cta-primary",
              )}
            >
              Open UNO Q AI Studio
              <ArrowUpRight className="size-4" />
            </Link>
          </div>
        </div>

        {/* Supervisor only: optional Pyro Connect WebSocket relay */}
        {isSupervisor && (
          <details className="group rounded-2xl border border-line bg-surface">
            <summary className="flex cursor-pointer select-none items-center justify-between px-5 py-4 text-[14.5px] font-semibold">
              <span className="flex items-center gap-2">
                <Radio className="size-4" /> Pyro Connect relay
              </span>
              <span className="text-[12.5px] font-normal text-ink-2">
                {isSample ? "Sample mode" : connected ? "UNO Q Live" : robot.link === "connecting" ? "Connecting…" : "Optional"}
              </span>
            </summary>
            <div className="-mt-2">
              <ConnectionPanel key={`${robot.serverUrl}|${robot.pairingCode}`} />
            </div>
          </details>
        )}
      </section>
    </div>
  );
}

function CameraPanel({
  isSample,
  onSwitchLive,
  unoqBaseUrl,
}: {
  isSample: boolean;
  onSwitchLive: () => void;
  unoqBaseUrl: string;
}) {
  const robot = useRobot();
  const [now, setNow] = useState(0);
  const [streamNonce, setStreamNonce] = useState(0);
  const overlayCanvasRef = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    if (isSample) return;
    const id = window.setInterval(() => setNow(Date.now()), 2000);
    return () => window.clearInterval(id);
  }, [isSample]);
  const fresh = Boolean(robot.camera.at && (now === 0 || now - robot.camera.at < 6000));
  const showFeed = !isSample && Boolean(robot.roverConnected && robot.camera.src);
  const isRelayDataFrame = Boolean(robot.camera.src?.startsWith("data:"));
  const fpsLabel = showFeed && robot.camera.fps != null && robot.camera.fps > 0 ? ` · ${robot.camera.fps.toFixed(1)} fps` : "";

  // Render HiDPI bounding boxes + calibrated distance (~X.X ft / XX cm) directly over the live feed
  useEffect(() => {
    const canvas = overlayCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const drawOverlay = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = canvas.clientWidth || 640;
      const h = canvas.clientHeight || 360;
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      if (!showFeed) return;
      const [srcW, srcH] = robot.frameSize ?? [1280, 720];
      const scale = Math.min(w / srcW, h / srcH);
      const dispW = srcW * scale;
      const dispH = srcH * scale;
      const offX = (w - dispW) / 2;
      const offY = (h - dispH) / 2;

      const drawBox = (det: UnoQLiveDetection, stroke: string) => {
        const [x1, y1, x2, y2] = det.bbox_xyxy;
        const bx = offX + x1 * scale;
        const by = offY + y1 * scale;
        const bw = Math.max(8, (x2 - x1) * scale);
        const bh = Math.max(8, (y2 - y1) * scale);
        ctx.strokeStyle = stroke;
        ctx.lineWidth = 2;
        ctx.strokeRect(bx, by, bw, bh);

        const distCm = det.distance_cm;
        const distLabel =
          typeof distCm === "number" && Number.isFinite(distCm)
            ? ` · ~${(det.distance_ft ?? distCm / 30.48).toFixed(1)} ft (${Math.round(distCm)} cm)`
            : "";
        const label = `${det.label.toUpperCase()} ${Math.round(det.confidence * 100)}%${distLabel}`;
        ctx.font = "600 11px ui-monospace, SFMono-Regular, Menlo, monospace";
        const tw = ctx.measureText(label).width + 12;
        const maxLabelX = Math.max(offX, offX + dispW - tw);
        const labelX = Math.max(offX, Math.min(bx, maxLabelX));
        const labelY = Math.max(offY, by - 20);
        ctx.fillStyle = "rgba(2, 7, 10, 0.85)";
        ctx.fillRect(labelX, labelY, tw, 18);
        ctx.fillStyle = stroke;
        ctx.fillText(label, labelX + 6, labelY + 13);
      };

      for (const ob of robot.obstacleDetections) {
        drawBox(ob, ob.label === "person" ? "#F59E0B" : "#0297DE");
      }
      for (const fd of robot.fireDetections) {
        drawBox(fd, fd.label === "dangerous_fire" ? "#FC734D" : fd.label === "safe_candle_or_flame" ? "#2ECC71" : "#94A3B8");
      }
    };

    drawOverlay();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => drawOverlay());
    ro.observe(canvas);
    return () => ro.disconnect();
  }, [showFeed, robot.fireDetections, robot.obstacleDetections, robot.frameSize]);

  return (
    <div className="overflow-hidden rounded-2xl border border-line bg-[#07080a]">
      <div className="relative aspect-video bg-black">
        {isSample ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src="/images/demo-detect.jpg" alt="Sample preview of PyroBot camera" className="absolute inset-0 size-full object-cover opacity-80" />
        ) : showFeed ? (
          <>
            {isRelayDataFrame ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={robot.camera.src!} alt="Live camera feed from PyroBot relay" className="absolute inset-0 size-full object-contain" />
            ) : (
              <ZeroLagCamera baseUrl={unoqBaseUrl} streamNonce={streamNonce} objectFit="contain" />
            )}
            <canvas ref={overlayCanvasRef} className="pointer-events-none absolute inset-0 h-full w-full" />
          </>
        ) : (
          <div className="flex size-full flex-col items-center justify-center gap-2.5 px-6 text-center text-white/80">
            <VideoOff className="size-8 text-white/50" />
            <p className="text-[15px] font-medium text-white">
              {robot.roverConnected ? "Waiting for live camera frames from Arduino UNO Q…" : "No live camera feed"}
            </p>
            <p className="max-w-sm text-[13px] text-white/60">
              {robot.roverConnected
                ? "The Arduino UNO Q is connected. The live stream will appear as soon as frames arrive."
                : "Arduino UNO Q is offline. Connect real hardware in UNO Q AI Studio to view the live stream."}
            </p>
            {!robot.roverConnected && (
              <Link
                href="/dashboard/uno-q"
                className="press mt-1 inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-3.5 py-1.5 text-[12.5px] font-medium text-white hover:bg-white/20"
              >
                UNO Q AI Studio <ArrowUpRight className="size-3.5" />
              </Link>
            )}
          </div>
        )}
        <div className="absolute left-3 top-3 flex flex-wrap gap-2">
          <span className="flex items-center gap-1.5 rounded-full bg-black/60 px-2.5 py-1 text-[12px] font-medium text-white backdrop-blur">
            <span className={cn("size-2 rounded-full", isSample ? "bg-ember" : showFeed && fresh ? "animate-pulse bg-[#ef4444]" : "bg-white/50")} />
            {isSample
              ? "Sample preview · not live"
              : showFeed
                ? `UNO Q camera · live${fpsLabel}`
                : robot.roverConnected
                  ? "UNO Q camera · waiting"
                  : "UNO Q camera · offline"}
          </span>
          {!isSample && robot.manualStop && <span className="rounded-full bg-estop px-2.5 py-1 text-[12px] font-semibold text-white">STOPPED</span>}
          {!isSample && robot.telemetry.fireActive && <span className="rounded-full bg-ember px-2.5 py-1 text-[12px] font-semibold text-on-ink">Fire</span>}
          {!isSample && robot.standoffCm != null && (
            <span className="rounded-full bg-black/65 px-2.5 py-1 font-mono text-[11.5px] font-semibold text-white backdrop-blur">
              ~{(robot.standoffCm / 30.48).toFixed(1)} ft ({Math.round(robot.standoffCm)} cm)
            </span>
          )}
        </div>
        {showFeed && !isRelayDataFrame && (
          <div className="absolute bottom-3 right-3">
            <button
              type="button"
              onClick={() => setStreamNonce((n) => n + 1)}
              aria-label="Refresh live camera stream"
              className="press inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-black/70 px-3 py-1.5 text-[12px] font-medium text-white backdrop-blur hover:bg-black/85"
            >
              <RefreshCw className="size-3.5" /> Refresh stream
            </button>
          </div>
        )}
        {isSample && (
          <div className="absolute bottom-3 right-3">
            <button
              type="button"
              onClick={onSwitchLive}
              className="press rounded-full bg-black/75 px-3 py-1.5 text-[12px] font-medium text-white backdrop-blur hover:bg-black/90"
            >
              Switch to Live UNO Q
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function ConnectionPanel() {
  const robot = useRobot();
  const [url, setUrl] = useState(robot.serverUrl);
  const [code, setCode] = useState(robot.pairingCode);
  const [hint, setHint] = useState<string | null>(null);
  const connected = robot.roverConnected;

  return (
    <div className="p-5">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[12.5px] text-ink-2">Optional WebSocket relay for remote UNO Q rovers</p>
        <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-[12px] font-medium", connected ? "bg-ok-soft text-ok" : "bg-line/60 text-ink-2")}>
          {connected ? "UNO Q Live" : robot.link === "connecting" ? "Connecting…" : "UNO Q Offline"}
        </span>
      </div>

      <form
        className="mt-3 flex flex-col gap-2.5"
        onSubmit={(e) => {
          e.preventDefault();
          robot.connect(url.trim(), code.trim());
        }}
      >
        <label className="text-[12.5px] font-medium text-ink-2">
          Relay server address
          <input
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            inputMode="url"
            className="mt-1 h-10 w-full rounded-lg border border-line bg-surface px-3 text-[14px] text-ink outline-none focus:border-ink-3"
          />
        </label>
        <label className="text-[12.5px] font-medium text-ink-2">
          Pairing code
          <div className="mt-1 flex gap-2">
            <input
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              placeholder="From the relay server window"
              autoComplete="off"
              className="h-10 min-w-0 flex-1 rounded-lg border border-line bg-surface px-3 font-mono text-[14px] uppercase tracking-[0.12em] text-ink outline-none placeholder:font-sans placeholder:normal-case placeholder:tracking-normal placeholder:text-ink-3 focus:border-ink-3"
            />
            <button
              type="button"
              onClick={async () => {
                const c = await robot.discoverPairingCode(url.trim());
                if (c) setCode(c);
                setHint(c ? "Found the code on this computer's relay server." : "Couldn't find it. Copy it from the relay server window.");
              }}
              className="press flex shrink-0 items-center gap-1.5 rounded-lg border border-line px-3 text-[13px] font-medium hover:bg-ink/[0.05]"
            >
              <Search className="size-3.5" /> Find
            </button>
          </div>
        </label>
        <div className="flex gap-2">
          <button
            type="submit"
            disabled={!url || !code || robot.link === "connecting"}
            className="press flex h-10 flex-1 items-center justify-center gap-2 rounded-lg bg-brand text-[14px] font-medium text-on-brand disabled:opacity-50"
          >
            <Plug className="size-4" /> {robot.link === "connecting" ? "Connecting…" : "Connect relay"}
          </button>
          {robot.relayConnected && (
            <button
              type="button"
              onClick={robot.disconnect}
              className="press flex h-10 items-center justify-center gap-1.5 rounded-lg border border-line px-3 text-[14px] font-medium hover:bg-ink/[0.05]"
            >
              <Unplug className="size-4" /> Disconnect
            </button>
          )}
        </div>
        <details className="text-[12.5px] text-ink-2">
          <summary className="cursor-pointer select-none font-medium">How to connect via Pyro Connect relay</summary>
          <ol className="mt-2 list-decimal space-y-1 pl-4">
            <li>
              In <code className="font-mono">WEB APP (PRANAV)/hero-site</code>, start the relay server and allow this site:
              <code suppressHydrationWarning className="mt-1 block break-all rounded bg-line/50 px-2 py-1 font-mono text-[11.5px]">
                PYRO_ALLOWED_ORIGINS={typeof window !== "undefined" ? window.location.origin : "http://localhost:3000"} node server/index.mjs
              </code>
            </li>
            <li>Copy the pairing code it prints (or press Find).</li>
            <li>
              Start the real rover client (<code className="font-mono">server/uno_q_client.py</code>) on the Arduino UNO Q, or connect directly in{" "}
              <Link href="/dashboard/uno-q" className="underline hover:text-ink">
                UNO Q AI Studio
              </Link>
              .
            </li>
          </ol>
        </details>
      </form>
      {(robot.error || hint) && <p className="mt-2.5 text-[13px] text-ink-2">{robot.error ?? hint}</p>}
    </div>
  );
}

function AlertsPanel({ alerts, isSample }: { alerts: RobotAlert[]; isSample: boolean }) {
  const tone: Record<RobotAlert["level"], string> = {
    fire: "bg-ember",
    deploy: "bg-ember",
    clear: "bg-ok",
    estop: "bg-estop",
    info: "bg-ink-3",
  };
  return (
    <div className="rounded-2xl border border-line bg-surface p-5">
      <h2 className="text-[15px] font-semibold">{isSample ? "Hardware alerts (Sample preview)" : "Live hardware alerts"}</h2>
      {isSample ? (
        <p className="mt-2 text-[13.5px] text-ink-3">Switch to Live UNO Q to stream real hardware alerts from the Arduino UNO Q.</p>
      ) : alerts.length === 0 ? (
        <p className="mt-2 text-[13.5px] text-ink-3">No alerts yet. Live events from the Arduino UNO Q show up here as they happen.</p>
      ) : (
        <ol className="mt-3 max-h-[260px] space-y-2.5 overflow-y-auto pr-1">
          {alerts.map((a) => (
            <li key={a.id} className="msg-in flex gap-3 text-[13.5px]">
              <span className={cn("mt-1.5 size-2 shrink-0 rounded-full", tone[a.level])} />
              <div className="min-w-0">
                <p className="text-ink">{a.message}</p>
                <p className="tabular text-[12px] text-ink-3">{new Date(a.timestamp).toLocaleTimeString([], { hour: "numeric", minute: "2-digit", second: "2-digit" })}</p>
              </div>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

function ActionButton({
  icon: Icon,
  label,
  sub,
  onClick,
  disabled,
  tone,
}: {
  icon: React.ElementType;
  label: string;
  sub?: string;
  onClick: () => void;
  disabled?: boolean;
  tone?: "ember";
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className={cn(
        "press flex min-h-[64px] w-full items-center gap-3.5 rounded-2xl border px-4 py-3 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-40",
        tone === "ember" ? "border-ember/40 bg-ember-soft hover:bg-ember/15" : "border-line bg-surface hover:bg-ink/[0.05]",
      )}
    >
      <Icon className={cn("size-5 shrink-0", tone === "ember" ? "text-ember" : "text-ink")} strokeWidth={1.9} />
      <span>
        <span className="block text-[15px] font-semibold text-ink">{label}</span>
        {sub && <span className="block text-[13px] text-ink-2">{sub}</span>}
      </span>
    </button>
  );
}
