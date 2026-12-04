"use client";

import Link from "next/link";
import { useEffect, useState, useSyncExternalStore } from "react";
import { OctagonX, Pause, Flame, RotateCcw, Plug, Unplug, Search, Radio, Cpu, ArrowUpRight, VideoOff } from "lucide-react";
import { useRobot, statusLabel, type RobotAlert } from "@/lib/robot";
import { getSavedUnoQUrl } from "@/lib/uno-q-live";
import { cn } from "@/lib/utils";

const noopSubscribe = () => () => {};

/**
 * Robot control. Always live, one account: connect to the Pyro Connect server, see the real
 * camera feed, stop Pyro, clear the stop, pause the wheels and lay/reload the fire blanket.
 */
export function RobotControl() {
  const robot = useRobot();
  const unoqUrl = useSyncExternalStore(noopSubscribe, getSavedUnoQUrl, () => "");
  const [note, setNote] = useState<{ tone: "ok" | "err"; text: string } | null>(null);
  const [confirmDeploy, setConfirmDeploy] = useState(false);
  const t = robot.telemetry;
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
  const confidence = t.fireActive && t.confidence != null ? `${t.confidence}% fire confidence` : null;
  const details = [confidence, battery, blanket, arm].filter(Boolean);

  return (
    <div className="mx-auto grid max-w-[1100px] gap-5 p-5 md:p-6 lg:grid-cols-[1.5fr_1fr]">
      <section aria-label="Camera and activity" className="flex flex-col gap-4">
        {/* Live robot status */}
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

        <section aria-label="Connect to Pyro" className="rounded-2xl border border-line bg-surface">
          <h2 className="flex items-center gap-2 px-5 pt-4 text-[15px] font-semibold">
            <Radio className="size-4" /> Connect to Pyro
          </h2>
          <ConnectionPanel key={`${robot.serverUrl}|${robot.pairingCode}`} />
        </section>

        <CameraPanel />
        <AlertsPanel alerts={robot.alerts} />
      </section>

      <section aria-label="Controls" className="flex flex-col gap-3">
        {/* E-stop: anyone */}
        {robot.manualStop ? (
          <div className="rounded-2xl border border-estop/40 bg-alert-soft p-5">
            <p className="flex items-center gap-2 text-[16px] font-semibold text-alert">
              <OctagonX className="size-5" /> Pyro is stopped
            </p>
            <p className="mt-1 text-[14px] text-ink-2">Wheels and arm are locked until you clear it.</p>
            <button
              onClick={() => run("Pyro can move again", robot.clearEstop)}
              className="press mt-3 h-11 w-full rounded-xl border border-line bg-surface text-[15px] font-semibold text-ink hover:bg-ink/[0.05]"
            >
              Clear the stop
            </button>
          </div>
        ) : (
          <button
            onClick={() => run("Pyro is stopped", robot.estop)}
            className="press flex h-24 w-full items-center justify-center gap-3 rounded-2xl bg-estop text-[22px] font-bold uppercase tracking-[0.06em] text-white shadow-[0_10px_30px_-10px_rgba(220,38,38,0.7),inset_0_-4px_0_rgba(0,0,0,0.2)] hover:brightness-110"
          >
            <OctagonX className="size-8" strokeWidth={2.2} /> Stop Pyro
          </button>
        )}

        {/* Fire blanket: always behind a confirm */}
        {!confirmDeploy ? (
          blanketLaid ? (
            <ActionButton
              icon={RotateCcw}
              label="Reload the fire blanket"
              sub="Stow the arm back to 0° after a fire"
              onClick={() => run("Blanket reloaded", robot.reloadBlanket)}
              disabled={robot.manualStop || !connected}
            />
          ) : (
            <ActionButton
              icon={Flame}
              label="Lay the fire blanket"
              sub="Small pan fires only. You'll confirm first."
              tone="ember"
              onClick={() => setConfirmDeploy(true)}
              disabled={robot.manualStop || t.deploying || !connected}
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
          disabled={robot.manualStop || !connected}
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
                connected ? "bg-ok-soft text-ok" : "bg-line/60 text-ink-2",
              )}
            >
              {connected ? "UNO Q Live" : "UNO Q Offline"}
            </span>
          </div>
          <p className="mt-1.5 text-[13px] text-ink-2">
            {connected
              ? "Connected to live Arduino UNO Q hardware telemetry and camera."
              : "Configure your Arduino UNO Q URL or load Atharv's .onnx models in UNO Q AI Studio."}
          </p>
          {unoqUrl && (
            <p className="mt-1.5 truncate font-mono text-[12px] text-ink-3" title={unoqUrl}>
              {unoqUrl}
            </p>
          )}
          <div className="mt-3 flex flex-col gap-2">
            <Link
              href="/dashboard/uno-q"
              className="press flex h-10 w-full items-center justify-center gap-1.5 rounded-xl border border-line bg-surface px-4 text-[14px] font-medium text-ink hover:bg-ink/[0.05]"
            >
              Open UNO Q AI Studio
              <ArrowUpRight className="size-4" />
            </Link>
          </div>
        </div>

      </section>
    </div>
  );
}

function CameraPanel() {
  const robot = useRobot();
  const [now, setNow] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 2000);
    return () => window.clearInterval(id);
  }, []);
  const fresh = Boolean(robot.camera.at && (now === 0 || now - robot.camera.at < 6000));
  const showFeed = Boolean(robot.roverConnected && robot.camera.src);
  const fpsLabel = showFeed && robot.camera.fps != null && robot.camera.fps > 0 ? ` · ${robot.camera.fps.toFixed(1)} fps` : "";

  return (
    <div className="overflow-hidden rounded-2xl border border-line bg-[#07080a]">
      <div className="relative aspect-video">
        {showFeed ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={robot.camera.src!} alt="Live view from PyroBot's Arduino UNO Q camera" className="absolute inset-0 size-full object-cover" />
        ) : (
          <div className="flex size-full flex-col items-center justify-center gap-2.5 px-6 text-center text-white/80">
            <VideoOff className="size-8 text-white/50" />
            <p className="text-[15px] font-medium text-white">
              {robot.roverConnected ? "Waiting for live camera frames from Arduino UNO Q…" : "No live camera feed"}
            </p>
            <p className="max-w-sm text-[13px] text-white/60">
              {robot.roverConnected
                ? "The Arduino UNO Q is connected. The live MJPEG stream will appear as soon as frames arrive."
                : "Pyro isn't connected. Use Connect to Pyro above to see the live camera."}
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
            <span className={cn("size-2 rounded-full", showFeed && fresh ? "animate-pulse bg-[#ef4444]" : "bg-white/50")} />
            {showFeed
              ? `UNO Q camera · live${fpsLabel}`
              : robot.roverConnected
                ? "UNO Q camera · waiting"
                : "UNO Q camera · offline"}
          </span>
          {robot.manualStop && <span className="rounded-full bg-estop px-2.5 py-1 text-[12px] font-semibold text-white">STOPPED</span>}
          {robot.telemetry.fireActive && <span className="rounded-full bg-ember px-2.5 py-1 text-[12px] font-semibold text-on-ink">Fire</span>}
        </div>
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
        <p className="text-[12.5px] text-ink-2">Type the address and code that <code className="font-mono">npm run pair</code> printed.</p>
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
          Server address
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
              placeholder="6 letters/numbers"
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
            <Plug className="size-4" /> {robot.link === "connecting" ? "Connecting…" : "Connect"}
          </button>
          {robot.link === "connected" && (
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
          <summary className="cursor-pointer select-none font-medium">How to connect</summary>
          <ol className="mt-2 list-decimal space-y-1 pl-4">
            <li>Put this computer, the laptop wired to Pyro and Pyro on the same Wi-Fi.</li>
            <li>
              On the laptop wired to Pyro, in <code className="font-mono">WEB APP (PRANAV)/hero-site</code>, run{" "}
              <code className="font-mono">npm run pair</code>.
            </li>
            <li>Type the address and code it prints here, then press Connect.</li>
            <li>Start the robot with the command it prints. The camera shows up here once Pyro is online.</li>
          </ol>
        </details>
      </form>
      {(robot.error || hint) && <p className="mt-2.5 text-[13px] text-ink-2">{robot.error ?? hint}</p>}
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
      <h2 className="text-[15px] font-semibold">Live hardware alerts</h2>
      {alerts.length === 0 ? (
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
