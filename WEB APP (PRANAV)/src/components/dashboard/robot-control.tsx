"use client";

import { useEffect, useRef, useState } from "react";
import { Camera, CameraOff, OctagonX, Pause, Lightbulb, LightbulbOff, Flame, RotateCcw, Plug, Unplug, Search, Play, BatteryMedium, Radio, Info } from "lucide-react";
import { useRobot, statusLabel, type RobotAlert } from "@/lib/robot";
import { useDemoUser } from "@/lib/demo-user";
import { cn } from "@/lib/utils";

/** Robot control: live camera, E-stop, simple commands, status, alerts and the connection. */
export function RobotControl() {
  const robot = useRobot();
  const { user } = useDemoUser();
  const isSupervisor = user.role === "Supervisor";
  const [note, setNote] = useState<{ tone: "ok" | "err"; text: string } | null>(null);
  const [confirmDeploy, setConfirmDeploy] = useState(false);
  const t = robot.telemetry;
  const live = robot.mode === "live";

  async function run(label: string, fn: () => Promise<{ ok: boolean; error?: string }>) {
    const r = await fn();
    setNote(r.ok ? { tone: "ok", text: label } : { tone: "err", text: r.error || "That didn't work." });
  }

  useEffect(() => {
    if (!note) return;
    const id = window.setTimeout(() => setNote(null), 4000);
    return () => window.clearTimeout(id);
  }, [note]);

  return (
    <div className="mx-auto grid max-w-[1200px] gap-5 p-5 md:p-6 xl:grid-cols-[1.6fr_1fr]">
      {/* Camera */}
      <section aria-labelledby="cam" className="flex flex-col gap-3">
        <CameraPanel />
        <AlertsPanel alerts={robot.alerts} />
      </section>

      {/* Controls */}
      <section aria-labelledby="controls" className="flex flex-col gap-4">
        <h2 id="controls" className="sr-only">Controls</h2>

        {/* E-stop */}
        <div className={cn("rounded-2xl border p-5", robot.manualStop ? "border-estop/40 bg-alert-soft" : "border-line bg-surface")}>
          {robot.manualStop ? (
            <div className="flex flex-col gap-3">
              <p className="flex items-center gap-2 text-[15px] font-semibold text-alert">
                <OctagonX className="size-5" /> E-stop is on
              </p>
              <p className="text-[14px] text-ink-2">Motors and the arm are locked. {robot.manualStopReason ? `(${robot.manualStopReason})` : ""}</p>
              {isSupervisor ? (
                <button onClick={() => run("E-stop cleared", robot.clearEstop)} className="press h-11 rounded-xl border border-line bg-surface text-[15px] font-semibold text-ink hover:bg-black/[0.03]">
                  Clear E-stop
                </button>
              ) : (
                <p className="text-[13.5px] text-ink-2">Only a supervisor can clear it. Switch to Dana from your avatar to try it.</p>
              )}
            </div>
          ) : (
            <button
              onClick={() => run("E-stop on. Pyro is locked.", robot.estop)}
              className="press group flex h-24 w-full items-center justify-center gap-3 rounded-2xl bg-estop text-[22px] font-bold uppercase tracking-[0.06em] text-white shadow-[0_10px_30px_-10px_rgba(220,38,38,0.7),inset_0_-4px_0_rgba(0,0,0,0.2)] hover:brightness-110"
            >
              <OctagonX className="size-8" strokeWidth={2.2} /> E-stop
            </button>
          )}
          <p className="mt-3 text-center text-[12.5px] text-ink-3">Anyone can stop Pyro. The red button on the robot does the same.</p>
        </div>

        {/* Simple controls */}
        <div className="grid grid-cols-2 gap-2.5">
          <ControlButton icon={Pause} label="Stop motors" onClick={() => run("Motors stopped", robot.stopMotors)} />
          <ControlButton
            icon={t.ledBarOn ? LightbulbOff : Lightbulb}
            label={t.ledBarOn ? "Light bar off" : "Light bar on"}
            onClick={() => run(t.ledBarOn ? "Light bar off" : "Light bar on", () => robot.setLedBar(!t.ledBarOn))}
            disabled={robot.manualStop}
          />
          <ControlButton
            icon={Flame}
            label="Lay fire blanket"
            tone="ember"
            onClick={() => setConfirmDeploy(true)}
            disabled={robot.manualStop || t.deploying || t.blanketLoaded === false}
          />
          <ControlButton icon={RotateCcw} label="Reload blanket" onClick={() => run("Blanket reloaded", robot.reloadBlanket)} disabled={robot.manualStop || t.blanketLoaded !== false} />
        </div>

        {confirmDeploy && (
          <div role="alertdialog" aria-label="Confirm fire blanket" className="msg-in rounded-2xl border border-ember/40 bg-ember-soft p-4">
            <p className="text-[15px] font-semibold text-ink">Lay the fire blanket now?</p>
            <p className="mt-1 text-[13.5px] text-ink-2">Only for a small pan fire. Make sure nobody&apos;s hands are near the pan.</p>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <button onClick={() => setConfirmDeploy(false)} className="press h-10 rounded-lg border border-line bg-surface text-[14px] font-medium">Cancel</button>
              <button
                onClick={() => {
                  setConfirmDeploy(false);
                  run("Laying the fire blanket", robot.deployBlanket);
                }}
                className="press h-10 rounded-lg bg-ember text-[14px] font-semibold text-white"
              >
                Confirm
              </button>
            </div>
          </div>
        )}

        {note && (
          <p role="status" className={cn("msg-in rounded-lg px-3 py-2 text-[13.5px]", note.tone === "ok" ? "bg-ok-soft text-ok" : "bg-alert-soft text-alert")}>
            {note.text}
          </p>
        )}

        {/* Status */}
        <div className="rounded-2xl border border-line bg-surface p-5">
          <h2 className="text-[15px] font-semibold">Status</h2>
          <dl className="mt-3 divide-y divide-line text-[14px]">
            <Row label="State" value={statusLabel(t.status, robot.manualStop)} />
            <Row label="Battery" value={t.batteryPct != null ? `${Math.round(t.batteryPct)}%` : "—"} icon={BatteryMedium} />
            <Row label="Fire blanket" value={t.blanketLoaded === false ? "Laid (needs reload)" : t.blanketLoaded ? "Loaded" : "—"} />
            <Row label="Arm" value={t.armAngleDeg != null ? `${Math.round(t.armAngleDeg)}°` : "—"} />
            {t.fireActive && <Row label="Fire confidence" value={t.confidence != null ? `${Math.round(t.confidence * (t.confidence <= 1 ? 100 : 1))}%` : "Detected"} />}
          </dl>
          {t.deploying && (
            <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-line">
              <div className="h-full rounded-full bg-ember transition-[width] duration-300" style={{ width: `${t.deployProgress ?? 0}%` }} />
            </div>
          )}
        </div>

        <ConnectionPanel key={`${robot.serverUrl}|${robot.pairingCode}`} />
      </section>

      {!live && (
        <p className="flex items-start gap-2 text-[13px] text-ink-3 xl:col-span-2">
          <Info className="mt-0.5 size-4 shrink-0" />
          You&apos;re controlling the demo robot in this browser. Connect to the Pyro server below to control the real PyroBot (or its simulator).
        </p>
      )}
    </div>
  );
}

function CameraPanel() {
  const robot = useRobot();
  const video = useRef<HTMLVideoElement>(null);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [camError, setCamError] = useState<string | null>(null);
  const live = robot.mode === "live";
  const [now, setNow] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 2000);
    return () => window.clearInterval(id);
  }, []);
  const fresh = Boolean(robot.camera.at && (now === 0 || now - robot.camera.at < 6000));

  useEffect(() => {
    if (video.current) video.current.srcObject = stream;
  }, [stream]);
  useEffect(() => () => stream?.getTracks().forEach((tr) => tr.stop()), [stream]);

  async function startDeviceCamera() {
    setCamError(null);
    try {
      const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false });
      setStream(s);
    } catch {
      setCamError("Camera blocked. Allow camera access in your browser to use this device's camera.");
    }
  }
  function stopDeviceCamera() {
    stream?.getTracks().forEach((tr) => tr.stop());
    setStream(null);
  }

  const source = live && robot.camera.src ? "robot" : stream ? "device" : null;

  return (
    <div className="overflow-hidden rounded-2xl border border-line bg-[#07080a]">
      <div className="relative aspect-video">
        {source === "robot" && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={robot.camera.src!} alt="Live view from PyroBot's on-board camera" className="absolute inset-0 size-full object-cover" />
        )}
        {source === "device" && <video ref={video} autoPlay playsInline muted aria-label="This device's camera" className="absolute inset-0 size-full object-cover" />}
        {!source && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 px-6 text-center text-white/70">
            <Camera className="size-7" strokeWidth={1.5} />
            <p className="text-[15px] text-white">{live ? "Waiting for Pyro's camera…" : "No camera yet"}</p>
            <p className="max-w-[44ch] text-[13px] text-white/55">
              {live ? "The rover streams here once it's online. Start the simulated rover if no robot is attached." : "Connect the robot to see its on-board camera, or try this device's camera."}
            </p>
            {camError && <p className="text-[13px] text-[#fca5a5]">{camError}</p>}
          </div>
        )}

        {/* Overlay chips */}
        <div className="absolute left-3 top-3 flex flex-wrap gap-2">
          {source && (
            <span className="flex items-center gap-1.5 rounded-full bg-black/60 px-2.5 py-1 text-[12px] font-medium text-white backdrop-blur">
              <span className={cn("size-2 rounded-full", source === "robot" && !fresh ? "bg-warn" : "bg-[#ef4444] animate-pulse")} />
              {source === "robot" ? `Pyro camera${robot.camera.fps ? ` · ${Math.round(robot.camera.fps)} fps` : ""}` : "This device's camera"}
            </span>
          )}
          {robot.manualStop && <span className="rounded-full bg-estop px-2.5 py-1 text-[12px] font-semibold text-white">E-STOP</span>}
          {robot.telemetry.fireActive && <span className="rounded-full bg-ember px-2.5 py-1 text-[12px] font-semibold text-white">Fire detected</span>}
        </div>
      </div>
      {!live && (
        <div className="flex items-center justify-between gap-3 border-t border-white/10 px-4 py-2.5">
          <p className="text-[12.5px] text-white/55">Camera</p>
          {stream ? (
            <button onClick={stopDeviceCamera} className="press flex items-center gap-1.5 rounded-full border border-white/20 px-3 py-1 text-[12.5px] font-medium text-white hover:bg-white/10">
              <CameraOff className="size-3.5" /> Turn off
            </button>
          ) : (
            <button onClick={startDeviceCamera} className="press flex items-center gap-1.5 rounded-full bg-white px-3 py-1 text-[12.5px] font-medium text-[#07080a] hover:bg-white/90">
              <Camera className="size-3.5" /> Use this device&apos;s camera
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function ConnectionPanel() {
  const robot = useRobot();
  const [url, setUrl] = useState(robot.serverUrl);
  const [code, setCode] = useState(robot.pairingCode);
  const [busy, setBusy] = useState(false);
  const [hint, setHint] = useState<string | null>(null);
  const live = robot.mode === "live";

  return (
    <div className="rounded-2xl border border-line bg-surface p-5">
      <div className="flex items-center justify-between">
        <h2 className="flex items-center gap-2 text-[15px] font-semibold">
          <Radio className="size-4" /> Robot connection
        </h2>
        <span className={cn("rounded-full px-2 py-0.5 text-[12px] font-medium", live ? "bg-ok-soft text-ok" : "bg-line/60 text-ink-2")}>
          {live ? (robot.roverConnected ? (robot.simulationRunning ? "Live · simulator" : "Live · PyroBot") : "Server only · rover offline") : robot.link === "connecting" ? "Connecting…" : "Demo robot"}
        </span>
      </div>

      {live ? (
        <div className="mt-3 flex flex-col gap-2.5">
          <p className="truncate text-[13px] text-ink-2">{robot.serverUrl}</p>
          {!robot.roverConnected && (
            <button
              onClick={async () => {
                setBusy(true);
                const r = await robot.startSimulator();
                setBusy(false);
                setHint(r.ok ? "Simulated rover starting…" : r.error ?? null);
              }}
              disabled={busy}
              className="press flex h-10 items-center justify-center gap-2 rounded-lg bg-ink text-[14px] font-medium text-white disabled:opacity-60"
            >
              <Play className="size-4" /> Start the simulated rover
            </button>
          )}
          <button onClick={robot.disconnect} className="press flex h-10 items-center justify-center gap-2 rounded-lg border border-line text-[14px] font-medium hover:bg-black/[0.03]">
            <Unplug className="size-4" /> Disconnect
          </button>
        </div>
      ) : (
        <form
          className="mt-3 flex flex-col gap-2.5"
          onSubmit={(e) => {
            e.preventDefault();
            robot.connect(url.trim(), code.trim());
          }}
        >
          <label className="text-[12.5px] font-medium text-ink-2">
            Server address
            <input value={url} onChange={(e) => setUrl(e.target.value)} inputMode="url" className="mt-1 h-10 w-full rounded-lg border border-line bg-surface px-3 text-[14px] text-ink outline-none focus:border-ink-3" />
          </label>
          <label className="text-[12.5px] font-medium text-ink-2">
            Pairing code
            <div className="mt-1 flex gap-2">
              <input
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                placeholder="From the server window"
                autoComplete="off"
                className="h-10 min-w-0 flex-1 rounded-lg border border-line bg-surface px-3 font-mono text-[14px] uppercase tracking-[0.12em] text-ink outline-none placeholder:font-sans placeholder:normal-case placeholder:tracking-normal placeholder:text-ink-3 focus:border-ink-3"
              />
              <button
                type="button"
                onClick={async () => {
                  const c = await robot.discoverPairingCode(url.trim());
                  if (c) setCode(c);
                  setHint(c ? "Found the code on this computer's server." : "Couldn't find it. Copy it from the server window.");
                }}
                className="press flex shrink-0 items-center gap-1.5 rounded-lg border border-line px-3 text-[13px] font-medium hover:bg-black/[0.03]"
              >
                <Search className="size-3.5" /> Find
              </button>
            </div>
          </label>
          <button type="submit" disabled={!url || !code || robot.link === "connecting"} className="press flex h-10 items-center justify-center gap-2 rounded-lg bg-ink text-[14px] font-medium text-white disabled:opacity-50">
            <Plug className="size-4" /> {robot.link === "connecting" ? "Connecting…" : "Connect"}
          </button>
          <details className="text-[12.5px] text-ink-2">
            <summary className="cursor-pointer select-none font-medium">How to connect the real robot</summary>
            <ol className="mt-2 list-decimal space-y-1 pl-4">
              <li>
                In <code className="font-mono">TempShreyansh</code>, start the server and allow this site:
                <code suppressHydrationWarning className="mt-1 block break-all rounded bg-line/50 px-2 py-1 font-mono text-[11.5px]">
                  PYRO_ALLOWED_ORIGINS={typeof window !== "undefined" ? window.location.origin : "http://localhost:3000"} node server/index.mjs
                </code>
              </li>
              <li>Copy the pairing code it prints (or press Find).</li>
              <li>Turn on the rover (<code className="font-mono">server/uno_q_client.py</code>), or press &quot;Start the simulated rover&quot; once connected.</li>
            </ol>
          </details>
        </form>
      )}
      {(robot.error || (hint && !(live && robot.roverConnected))) && <p className="mt-2.5 text-[13px] text-ink-2">{robot.error ?? hint}</p>}
    </div>
  );
}

function AlertsPanel({ alerts }: { alerts: RobotAlert[] }) {
  const tone: Record<RobotAlert["level"], string> = {
    fire: "bg-ember",
    deploy: "bg-ember",
    clear: "bg-ok",
    estop: "bg-estop",
    info: "bg-ink-3",
  };
  return (
    <div className="rounded-2xl border border-line bg-surface p-5">
      <h2 className="text-[15px] font-semibold">Robot alerts</h2>
      {alerts.length === 0 ? (
        <p className="mt-2 text-[13.5px] text-ink-3">Nothing yet. Alerts from Pyro show up here as they happen.</p>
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

function ControlButton({
  icon: Icon,
  label,
  onClick,
  disabled,
  tone,
}: {
  icon: React.ElementType;
  label: string;
  onClick: () => void;
  disabled?: boolean;
  tone?: "ember";
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className={cn(
        "press flex h-[72px] flex-col items-center justify-center gap-1.5 rounded-xl border text-[13.5px] font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40",
        tone === "ember" ? "border-ember/40 bg-ember-soft text-ember hover:bg-ember/15" : "border-line bg-surface text-ink hover:bg-black/[0.03]",
      )}
    >
      <Icon className="size-5" strokeWidth={1.8} />
      {label}
    </button>
  );
}

function Row({ label, value, icon: Icon }: { label: string; value: string; icon?: React.ElementType }) {
  return (
    <div className="flex items-center justify-between py-2">
      <dt className="flex items-center gap-2 text-ink-2">
        {Icon && <Icon className="size-4" />} {label}
      </dt>
      <dd className="tabular font-medium text-ink">{value}</dd>
    </div>
  );
}
