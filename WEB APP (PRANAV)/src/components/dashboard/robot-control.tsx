"use client";

import { useEffect, useState } from "react";
import { OctagonX, Pause, Flame, RotateCcw, Plug, Unplug, Search, Play, Radio, Hand, QrCode } from "lucide-react";
import { useRobot, statusLabel, type RobotAlert } from "@/lib/robot";
import { useDemoUser } from "@/lib/demo-user";
import { stationName } from "@/lib/demo-data";
import { cn } from "@/lib/utils";

/**
 * Robot control, kept to what staff actually do:
 * everyone: see the camera, E-stop, pause Pyro, lay the fire blanket by hand (with a confirm). Pyro also lays it on its own above 80%.
 * Dana (supervisor): clear an E-stop and connect the real robot.
 * Priya (chef): keep Pyro away from her station during a rush.
 */
export function RobotControl() {
  const robot = useRobot();
  const { user, isSupervisor } = useDemoUser();
  const [note, setNote] = useState<{ tone: "ok" | "err"; text: string } | null>(null);
  const [confirmDeploy, setConfirmDeploy] = useState(false);
  const [awayUntil, setAwayUntil] = useState<number | null>(null);
  const [pairOpen, setPairOpen] = useState(false);
  const t = robot.telemetry;
  // Same rule as the iPhone app: only a paired, online rover can be stopped or started.
  const paired = robot.mode === "live" && robot.roverConnected;
  const station = stationName(user.station);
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

  return (
    <div className="mx-auto grid max-w-[1100px] gap-5 p-5 md:p-6 lg:grid-cols-[1.5fr_1fr]">
      <section aria-label="Camera and activity" className="flex flex-col gap-4">
        {/* One plain sentence: what Pyro is doing */}
        <p className={cn("rounded-2xl border px-5 py-4 text-[16px] font-medium", t.fireActive ? "border-ember/40 bg-ember-soft text-ink" : "border-line bg-surface text-ink")}>
          {!paired ? (
            <>
              Pyro isn&apos;t paired yet
              <span className="font-normal text-ink-2"> · pair it to see and control the robot</span>
            </>
          ) : (
            <>
              {t.fireActive ? "🔥 Pyro sees a fire. " : ""}
              {statusLabel(t.status, robot.manualStop)}
              <span className="font-normal text-ink-2">{[battery, blanket].filter(Boolean).map((x) => ` · ${x}`).join("")}</span>
            </>
          )}
        </p>
        <CameraPanel />
        <AlertsPanel alerts={robot.alerts} />
      </section>

      <section aria-label="Controls" className="flex flex-col gap-3">
        {/* Main button, like the iPhone app: Pair the robot / Start Pyro / Stop Pyro */}
        {!paired ? (
          <>
            <button
              onClick={() => setPairOpen((o) => !o)}
              aria-expanded={pairOpen}
              className="press flex h-24 w-full items-center justify-center gap-3 rounded-2xl bg-brand text-[22px] font-bold tracking-[0.02em] text-on-brand shadow-[0_10px_30px_-12px_rgba(2,151,222,0.6)] hover:brightness-110"
            >
              <QrCode className="size-8" strokeWidth={2.2} /> Pair the robot
            </button>
            {pairOpen && (
              <div className="msg-in rounded-2xl border border-line bg-surface">
                <ConnectionPanel key={`${robot.serverUrl}|${robot.pairingCode}`} />
              </div>
            )}
          </>
        ) : robot.manualStop ? (
          <>
            <button
              onClick={() => run("Pyro can move again", robot.clearEstop)}
              disabled={!isSupervisor}
              className="press flex h-24 w-full items-center justify-center gap-3 rounded-2xl bg-ok text-[22px] font-bold uppercase tracking-[0.06em] text-white shadow-[0_10px_30px_-10px_rgba(22,163,74,0.6),inset_0_-4px_0_rgba(0,0,0,0.2)] hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Play className="size-8" strokeWidth={2.2} /> Start Pyro
            </button>
            <p className="text-center text-[13.5px] text-ink-2">
              {isSupervisor ? "Wheels and arm are locked until you start Pyro again." : "Only a supervisor can start Pyro again. Ask Dana."}
            </p>
          </>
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
            <ActionButton icon={RotateCcw} label="Reload the fire blanket" sub="Do this after a fire, once the arm is back" onClick={() => run("Blanket reloaded", robot.reloadBlanket)} disabled={!paired || robot.manualStop} />
          ) : (
            <ActionButton icon={Flame} label="Lay the fire blanket" sub="Small pan fires only. You'll confirm first." tone="ember" onClick={() => setConfirmDeploy(true)} disabled={!paired || robot.manualStop || t.deploying} />
          )
        ) : (
          <div role="alertdialog" aria-label="Confirm fire blanket" className="msg-in rounded-2xl border border-ember/40 bg-ember-soft p-4">
            <p className="text-[15px] font-semibold text-ink">Lay the fire blanket now?</p>
            <p className="mt-1 text-[13.5px] text-ink-2">Only for a small pan fire. Hands away from the pan.</p>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <button onClick={() => setConfirmDeploy(false)} className="press h-11 rounded-lg border border-line bg-surface text-[14px] font-medium">Cancel</button>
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

        <ActionButton icon={Pause} label="Pause Pyro" sub="Stops the wheels. Pyro waits where it is." onClick={() => run("Pyro paused", robot.stopMotors)} disabled={!paired || robot.manualStop} />

        {/* Chef only: keep Pyro out of the way at your station */}
        {!isSupervisor &&
          (awayUntil ? (
            <ActionButton icon={Play} label={`Let Pyro back to the ${station.toLowerCase()}`} sub="Pyro is staying away from your station for 20 minutes" onClick={() => { setAwayUntil(null); setNote({ tone: "ok", text: `Pyro can visit the ${station.toLowerCase()} again` }); }} />
          ) : (
            <ActionButton icon={Hand} label={`Keep Pyro away from the ${station.toLowerCase()}`} sub="For a rush. Pyro comes back on its own in 20 minutes." onClick={() => { setAwayUntil(Date.now() + 20 * 60_000); setNote({ tone: "ok", text: `Pyro will stay away from the ${station.toLowerCase()} for 20 minutes` }); }} />
          ))}

        {note && (
          <p role="status" className={cn("msg-in rounded-lg px-3 py-2 text-[13.5px]", note.tone === "ok" ? "bg-ok-soft text-ok" : "bg-alert-soft text-alert")}>
            {note.text}
          </p>
        )}

        {/* Supervisor only: change or unpair the robot once it's paired */}
        {isSupervisor && paired && (
          <details className="group mt-2 rounded-2xl border border-line bg-surface">
            <summary className="flex cursor-pointer select-none items-center justify-between px-5 py-4 text-[14.5px] font-semibold">
              <span className="flex items-center gap-2"><Radio className="size-4" /> Robot connection</span>
              <span className="text-[12.5px] font-normal text-ink-2">Paired</span>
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

function CameraPanel() {
  const robot = useRobot();
  const live = robot.mode === "live";
  const [now, setNow] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 2000);
    return () => window.clearInterval(id);
  }, []);
  const fresh = Boolean(robot.camera.at && (now === 0 || now - robot.camera.at < 6000));
  const showFeed = live && robot.camera.src;

  return (
    <div className="overflow-hidden rounded-2xl border border-line bg-[#07080a]">
      <div className="relative aspect-video">
        {showFeed ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={robot.camera.src!} alt="Live view from PyroBot's camera" className="absolute inset-0 size-full object-cover" />
        ) : (
          // eslint-disable-next-line @next/next/no-img-element
          <img src="/images/demo-detect.jpg" alt="Sample view from PyroBot's camera" className="absolute inset-0 size-full object-cover opacity-80" />
        )}
        <div className="absolute left-3 top-3 flex flex-wrap gap-2">
          <span className="flex items-center gap-1.5 rounded-full bg-black/60 px-2.5 py-1 text-[12px] font-medium text-white backdrop-blur">
            <span className={cn("size-2 rounded-full", showFeed && fresh ? "animate-pulse bg-[#ef4444]" : "bg-white/60")} />
            {showFeed ? "Pyro's camera · live" : "Pyro's camera · sample"}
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
  const [busy, setBusy] = useState(false);
  const [hint, setHint] = useState<string | null>(null);
  const live = robot.mode === "live";

  return (
    <div className="p-5">
      <div className="flex items-center justify-end">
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
              className="press flex h-10 items-center justify-center gap-2 rounded-lg bg-brand text-[14px] font-medium text-on-brand disabled:opacity-60"
            >
              <Play className="size-4" /> Start the simulated rover
            </button>
          )}
          <button onClick={robot.disconnect} className="press flex h-10 items-center justify-center gap-2 rounded-lg border border-line text-[14px] font-medium hover:bg-ink/[0.05]">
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
                className="press flex shrink-0 items-center gap-1.5 rounded-lg border border-line px-3 text-[13px] font-medium hover:bg-ink/[0.05]"
              >
                <Search className="size-3.5" /> Find
              </button>
            </div>
          </label>
          <button type="submit" disabled={!url || !code || robot.link === "connecting"} className="press flex h-10 items-center justify-center gap-2 rounded-lg bg-brand text-[14px] font-medium text-on-brand disabled:opacity-50">
            <Plug className="size-4" /> {robot.link === "connecting" ? "Connecting…" : "Connect"}
          </button>
          <details className="text-[12.5px] text-ink-2">
            <summary className="cursor-pointer select-none font-medium">How to connect the real robot</summary>
            <ol className="mt-2 list-decimal space-y-1 pl-4">
              <li>
                In <code className="font-mono">WEB APP (PRANAV)/hero-site</code>, start the server and allow this site:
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
      <h2 className="text-[15px] font-semibold">What Pyro did</h2>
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
