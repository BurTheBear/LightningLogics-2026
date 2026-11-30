"use client";

// A live (simulated) fire alert: what staff see when Pyro spots a small fire.
// Pyro stops and waits. Nothing happens until a person taps Confirm; then the
// arm lays the fire blanket, with a manual stop the whole time. Used in the
// assistant chat and in the Story tab's live demo.

import { useEffect, useRef, useState } from "react";
import { BorderBeam } from "border-beam";
import { CircleCheck, CircleDashed, Flame, OctagonX } from "lucide-react";
import { DetectionSnapshot } from "@/components/dashboard/detection-snapshot";
import { demoUsers, sampleSnapshots, zones, type DemoUser, type ZoneId } from "@/lib/demo-data";
import { logLiveFire } from "@/lib/live-events";
import { speechLang, type Lang } from "@/lib/pyro-lang";
import { speak } from "@/lib/use-voice";
import { cn } from "@/lib/utils";

export type AlertOutcome = "out" | "dismissed" | "stopped";
type Stage = "alert" | "deploying" | "smothering" | AlertOutcome;

const ZONE_ES: Partial<Record<ZoneId, string>> = { grill: "Parrilla", fryers: "Freidoras", prep: "Preparación", pass: "Pase", dish: "Lavado", walkin: "Cámara fría" };

// Sample camera frame + AI box until the real vision model sends one.
const SNAPSHOT = sampleSnapshots.closeUp;
const CONFIDENCE = SNAPSHOT.detections[0].confidence;

function strings(lang: Lang, zone: string, who: string) {
  return lang === "es"
    ? {
        heading: `${zone} · Fuego pequeño detectado`,
        ask: "¿Colocar la manta contra incendios de 14×14 in?",
        confirm: "Confirmar",
        dismiss: "Descartar",
        stop: "Paro manual",
        steps: [
          "Detectado por la IA a bordo",
          "Pyro se detuvo a distancia segura, brazo retraído",
          "Esperando a que una persona confirme",
          "El brazo coloca la manta",
          "Fuego apagado y registrado",
        ],
        said: {
          alert: `Pyro detectó un fuego pequeño en ${zone}. ¿Coloco la manta? Toca Confirmar.`,
          deploying: `${who} confirmó. El brazo está colocando la manta.`,
          out: "Fuego apagado. Lo registré. Recuerden revisar la manta.",
          dismissed: "Alerta descartada. Sigo vigilando.",
          stopped: "Brazo detenido con el paro manual. Sigo vigilando.",
        },
        result: {
          out: `Fuego apagado. Registrado: confirmado por ${who}.`,
          dismissed: `Descartado por ${who}. Pyro sigue vigilando.`,
          stopped: `Brazo detenido por ${who}. Pyro sigue vigilando.`,
        },
        sure: "seguro",
      }
    : {
        heading: `${zone} · Small fire detected`,
        ask: "Deploy the 14×14 in fire blanket?",
        confirm: "Confirm",
        dismiss: "Dismiss",
        stop: "Manual stop",
        steps: [
          "Spotted by the on-board AI",
          "Pyro stopped at a safe distance, arm retracted",
          "Waiting for a person to confirm",
          "Arm lays the fire blanket",
          "Fire out and logged",
        ],
        said: {
          alert: `Pyro spotted a small fire at the ${zone.toLowerCase()}. Should I deploy the blanket? Tap Confirm.`,
          deploying: `${who} confirmed. The arm is laying the blanket.`,
          out: "Fire's out. I've logged it. Remember to check the blanket.",
          dismissed: "Alert dismissed. I'll keep watching.",
          stopped: "Arm stopped with the manual stop. I'll keep watching.",
        },
        result: {
          out: `Fire out. Logged, confirmed by ${who}.`,
          dismissed: `Dismissed by ${who}. Pyro keeps watching.`,
          stopped: `Arm stopped by ${who}. Pyro keeps watching.`,
        },
        sure: "sure",
      };
}

const photo: Record<Stage, string> = {
  alert: "/images/demo-detect.jpg",
  deploying: "/images/demo-confirm.jpg",
  smothering: "/images/demo-smother.jpg",
  out: "/images/demo-smother.jpg",
  dismissed: "/images/demo-detect.jpg",
  stopped: "/images/demo-confirm.jpg",
};

export function FireAlert({
  zone = "grill",
  lang,
  user,
  anyoneCanConfirm = false,
  narrate = false,
  stacked = false,
  onDone,
}: {
  zone?: ZoneId;
  lang: Lang;
  user: DemoUser;
  /** Story demo: let whoever is watching confirm. */
  anyoneCanConfirm?: boolean;
  /** Read each step aloud. */
  narrate?: boolean;
  /** Photo on top instead of beside the text (for narrow columns). */
  stacked?: boolean;
  onDone?: (outcome: AlertOutcome) => void;
}) {
  const [stage, setStage] = useState<Stage>("alert");
  const [by, setBy] = useState(user.firstName);
  const timers = useRef<number[]>([]);
  const shownAt = useRef(0); // when the alert appeared, to log how fast a person answered
  const zoneLabel = lang === "es" ? ZONE_ES[zone] ?? zone : zones.find((z) => z.id === zone)?.name ?? zone;
  const t = strings(lang, zoneLabel, by);
  const canAct = anyoneCanConfirm || user.role === "Supervisor" || user.station === zone;
  const stationChef = demoUsers.find((u) => u.station === zone);
  const supervisor = demoUsers.find((u) => u.role === "Supervisor");

  useEffect(() => () => timers.current.forEach((id) => window.clearTimeout(id)), []);
  useEffect(() => {
    shownAt.current = Date.now();
    if (narrate) speak(t.said.alert, speechLang(lang));
    // Only when the alert first appears.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function finish(outcome: AlertOutcome, name: string) {
    timers.current.forEach((id) => window.clearTimeout(id));
    setStage(outcome);
    const responseSeconds = Math.max(1, Math.round((Date.now() - shownAt.current) / 1000));
    logLiveFire(zone, outcome, name, CONFIDENCE, { responseSeconds, snapshot: SNAPSHOT });
    if (narrate) speak(strings(lang, zoneLabel, name).said[outcome], speechLang(lang));
    onDone?.(outcome);
  }

  function confirm() {
    const name = user.firstName;
    setBy(name);
    setStage("deploying");
    if (narrate) speak(strings(lang, zoneLabel, name).said.deploying, speechLang(lang));
    timers.current.push(window.setTimeout(() => setStage("smothering"), 1800));
    timers.current.push(window.setTimeout(() => finish("out", name), 3800));
  }

  const stepDone = (i: number) =>
    stage === "out" ? true : stage === "smothering" ? i < 4 : stage === "deploying" ? i < 3 : i < 2;
  const stepActive = (i: number) =>
    (stage === "alert" && i === 2) || (stage === "deploying" && i === 3) || (stage === "smothering" && i === 3);
  const finished = stage === "out" || stage === "dismissed" || stage === "stopped";
  const working = stage === "deploying" || stage === "smothering";

  return (
    <BorderBeam active={stage === "alert" || working} size="md" colorVariant="sunset" theme="light" strength={0.9} className="rounded-2xl">
      <div className="overflow-hidden rounded-2xl border border-ember/30 bg-surface">
        <div className={cn("grid gap-0", !stacked && "sm:grid-cols-[260px_1fr]")}>
          <div className={cn("relative aspect-video bg-[#101012]", !stacked && "sm:aspect-auto")}>
            {stage === "alert" ? (
              // AI snapshot: the camera frame with a box around the flame.
              <div className="msg-in absolute inset-0 flex items-center">
                <DetectionSnapshot snapshot={SNAPSHOT} station={zoneLabel} sureWord={t.sure} />
              </div>
            ) : (
              // eslint-disable-next-line @next/next/no-img-element
              <img key={photo[stage]} src={photo[stage]} alt="" className="msg-in absolute inset-0 size-full object-cover" />
            )}
            {stage === "alert" && (
              <span className="absolute left-2 top-2 inline-flex items-center gap-1 rounded-full bg-ember px-2 py-0.5 text-[11px] font-semibold uppercase tracking-[0.04em] text-white">
                <Flame className="size-3" /> Live
              </span>
            )}
          </div>
          <div className="space-y-3 p-4">
            <div>
              <p className="flex items-center gap-2 text-[15px] font-semibold text-ink">
                <Flame className="size-4 text-ember" /> {t.heading}
              </p>
              <p className="text-[13px] text-ink-3">
                {Math.round(CONFIDENCE * 100)}% {t.sure} · {lang === "es" ? "simulación de demo" : "demo simulation"}
              </p>
            </div>
            <ol className="space-y-1 text-[14px]">
              {t.steps.map((s, i) => (
                <li key={s} className={cn("flex items-center gap-2", !stepDone(i) && !stepActive(i) && "text-ink-3")}>
                  {stepDone(i) ? (
                    <CircleCheck className="size-4 shrink-0 text-ok" />
                  ) : (
                    <CircleDashed className={cn("size-4 shrink-0", stepActive(i) ? "animate-spin text-ember" : "text-ink-3")} />
                  )}
                  {s}
                </li>
              ))}
            </ol>

            {stage === "alert" && (
              <div className="space-y-2">
                <p className="text-[15px] font-medium text-ink">{t.ask}</p>
                <div className="flex flex-wrap gap-2">
                  <button
                    onClick={confirm}
                    disabled={!canAct}
                    className="press rounded-full bg-ember px-4 py-1.5 text-[14px] font-semibold text-white hover:bg-[#a8380a] disabled:opacity-40"
                  >
                    {t.confirm}
                  </button>
                  <button
                    onClick={() => finish("dismissed", user.firstName)}
                    disabled={!canAct}
                    className="press rounded-full border border-line px-4 py-1.5 text-[14px] font-medium text-ink hover:bg-ink/[0.05] disabled:opacity-40"
                  >
                    {t.dismiss}
                  </button>
                </div>
                {!canAct && (
                  <p className="text-[13px] text-ink-2">
                    {lang === "es"
                      ? `Solo ${stationChef?.firstName ?? "el chef de la estación"} (${zoneLabel}) o ${supervisor?.firstName ?? "el supervisor"} (Supervisor) pueden confirmar. Cambia de persona desde tu avatar.`
                      : `Only ${stationChef?.firstName ?? "the station chef"} (${zoneLabel}) or ${supervisor?.firstName ?? "the supervisor"} (Supervisor) can confirm. Switch people from your avatar.`}
                  </p>
                )}
              </div>
            )}

            {working && (
              <button
                onClick={() => finish("stopped", user.firstName)}
                className="press inline-flex items-center gap-1.5 rounded-full border border-ember px-3.5 py-1.5 text-[13.5px] font-semibold text-ember hover:bg-ember-soft"
              >
                <OctagonX className="size-4" /> {t.stop}
              </button>
            )}

            {finished && (
              <p role="status" className={cn("text-[14.5px] font-medium", stage === "out" ? "text-ok" : "text-ink")}>
                {t.result[stage]}
              </p>
            )}
          </div>
        </div>
      </div>
    </BorderBeam>
  );
}
