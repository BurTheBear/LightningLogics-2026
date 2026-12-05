"use client";

// A live (simulated) fire alert: what staff see when Pyro spots a small fire.
// Above 50% confidence Pyro approaches to 1.0 ft (30.5 cm) and lays the fire blanket on its own;
// staff see it happen and can hit the manual stop the whole time. Used in the assistant chat.

import { useEffect, useRef, useState } from "react";
import { BorderBeam } from "border-beam";
import { CircleCheck, CircleDashed, Flame, OctagonX } from "lucide-react";
import { zones, type DemoUser, type ZoneId } from "@/lib/demo-data";
import { logLiveFire } from "@/lib/live-events";
import { speechLang, type Lang } from "@/lib/pyro-lang";
import { speak } from "@/lib/use-voice";
import { cn } from "@/lib/utils";

export type AlertOutcome = "out" | "stopped";
type Stage = "alert" | "deploying" | "smothering" | AlertOutcome;

const ZONE_ES: Partial<Record<ZoneId, string>> = { grill: "Parrilla", fryers: "Freidoras", prep: "Preparación", pass: "Pase", dish: "Lavado", walkin: "Cámara fría" };

const CONFIDENCE = 0.96;

function strings(lang: Lang, zone: string, who: string) {
  return lang === "es"
    ? {
        heading: `${zone} · Fuego pequeño detectado`,
        stop: "Paro manual",
        steps: [
          "Detectado por la IA a bordo",
          "Pyro se detuvo a 1.0 ft (30.5 cm), brazo retraído",
          "Más de 50% seguro: coloca la manta solo",
          "El brazo coloca la manta",
          "Fuego apagado y registrado",
        ],
        said: {
          alert: `Pyro detectó un fuego pequeño en ${zone}. Voy a colocar la manta.`,
          deploying: "El brazo está colocando la manta. Usa el paro manual si hace falta.",
          out: "Fuego apagado. Lo registré. Recuerden revisar la manta.",
          stopped: "Brazo detenido con el paro manual. Sigo vigilando.",
        },
        result: {
          out: "Fuego apagado y registrado. Pyro colocó la manta solo.",
          stopped: `Brazo detenido por ${who}. Pyro sigue vigilando.`,
        },
        sure: "seguro",
      }
    : {
        heading: `${zone} · Small fire detected`,
        stop: "Manual stop",
        steps: [
          "Spotted by the on-board AI",
          "Pyro stopped at 1.0 ft (30.5 cm), arm retracted",
          "Over 50% sure: lays the blanket on its own",
          "Arm lays the fire blanket",
          "Fire out and logged",
        ],
        said: {
          alert: `Pyro spotted a small fire at the ${zone.toLowerCase()}. Laying the blanket now.`,
          deploying: "The arm is laying the blanket. Hit the manual stop if you need to.",
          out: "Fire's out. I've logged it. Remember to check the blanket.",
          stopped: "Arm stopped with the manual stop. I'll keep watching.",
        },
        result: {
          out: "Fire out and logged. Pyro laid the blanket on its own.",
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
  stopped: "/images/demo-confirm.jpg",
};

export function FireAlert({
  zone = "grill",
  lang,
  user,
  narrate = false,
  stacked = false,
  onDone,
}: {
  zone?: ZoneId;
  lang: Lang;
  user: DemoUser;
  /** Read each step aloud. */
  narrate?: boolean;
  /** Photo on top instead of beside the text (for narrow columns). */
  stacked?: boolean;
  onDone?: (outcome: AlertOutcome) => void;
}) {
  const [stage, setStage] = useState<Stage>("alert");
  const [by, setBy] = useState("Pyro");
  const timers = useRef<number[]>([]);
  const finishedRef = useRef(false);
  const zoneLabel = lang === "es" ? ZONE_ES[zone] ?? zone : zones.find((z) => z.id === zone)?.name ?? zone;
  const t = strings(lang, zoneLabel, by);

  useEffect(() => () => timers.current.forEach((id) => window.clearTimeout(id)), []);
  function finish(outcome: AlertOutcome, name: string) {
    if (finishedRef.current) return;
    finishedRef.current = true;
    timers.current.forEach((id) => window.clearTimeout(id));
    timers.current = [];
    setStage(outcome);
    logLiveFire(zone, outcome, name, CONFIDENCE);
    if (narrate) speak(strings(lang, zoneLabel, name).said[outcome], speechLang(lang));
    onDone?.(outcome);
  }

  function deploy() {
    if (finishedRef.current) return;
    const name = "Pyro";
    setStage("deploying");
    if (narrate) speak(strings(lang, zoneLabel, name).said.deploying, speechLang(lang));
    timers.current.push(window.setTimeout(() => !finishedRef.current && setStage("smothering"), 1800));
    timers.current.push(window.setTimeout(() => finish("out", name), 3800));
  }

  useEffect(() => {
    if (narrate) speak(t.said.alert, speechLang(lang));
    // Pyro deploys on its own: no one has to confirm.
    timers.current.push(window.setTimeout(deploy, 1600));
    // Only when the alert first appears.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const stepDone = (i: number) =>
    stage === "out" ? true : stage === "smothering" ? i < 4 : stage === "deploying" ? i < 3 : i < 2;
  const stepActive = (i: number) =>
    (stage === "alert" && i === 2) || (stage === "deploying" && i === 3) || (stage === "smothering" && i === 3);
  const finished = stage === "out" || stage === "stopped";
  const working = stage === "deploying" || stage === "smothering";

  return (
    <BorderBeam active={stage === "alert" || working} size="md" colorVariant="sunset" theme="dark" strength={0.9} className="rounded-2xl">
      <div className="overflow-hidden rounded-2xl border border-ember/30 bg-surface">
        <div className={cn("grid gap-0", !stacked && "sm:grid-cols-[220px_1fr]")}>
          <div className={cn("relative aspect-video bg-[#101012]", !stacked && "sm:aspect-auto")}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img key={photo[stage]} src={photo[stage]} alt="" className="msg-in absolute inset-0 size-full object-cover" />
            {stage === "alert" && (
              <span className="absolute left-2 top-2 inline-flex items-center gap-1 rounded-full bg-ember px-2 py-0.5 text-[11px] font-semibold uppercase tracking-[0.04em] text-on-ink">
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

            {(stage === "alert" || working) && (
              <button
                onClick={() => { setBy(user.firstName); finish("stopped", user.firstName); }}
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
