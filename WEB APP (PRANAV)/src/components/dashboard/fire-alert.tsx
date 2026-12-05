"use client";

// A live (simulated) fire alert: what staff see when Pyro spots a small fire.
// Above 50% confidence Pyro drives up to 1.0 ft (30.5 cm) and drags its AEGIS-DRAG passive
// floor-dragging fire blanket across the flames (zero arm motors); staff can hit E-STOP anytime.

import { useEffect, useRef, useState } from "react";
import gsap from "gsap";
import { BorderBeam } from "border-beam";
import { CircleCheck, CircleDashed, Flame, OctagonX, ShieldCheck } from "lucide-react";
import { zones, type DemoUser, type ZoneId } from "@/lib/demo-data";
import { logLiveFire } from "@/lib/live-events";
import { speechLang, type Lang } from "@/lib/pyro-lang";
import { speak } from "@/lib/use-voice";
import { cn } from "@/lib/utils";

export type AlertOutcome = "out" | "stopped";
type Stage = "alert" | "approaching" | "smothering" | AlertOutcome;

const ZONE_ES: Partial<Record<ZoneId, string>> = { grill: "Parrilla", fryers: "Freidoras", prep: "Preparación", pass: "Pase", dish: "Lavado", walkin: "Cámara fría" };

const CONFIDENCE = 0.96;

function strings(lang: Lang, zone: string, who: string) {
  return lang === "es"
    ? {
        heading: `${zone} · Fuego pequeño detectado`,
        stop: "Paro manual (E-STOP)",
        steps: [
          "Detectado por la IA a bordo (≥50% de confianza)",
          "PyroBot avanza a 1.0 ft (30.5 cm) de distancia",
          "Manta pasiva AEGIS-DRAG lista (sin motores de brazo)",
          "Arrastra la manta ignífuga pasiva sobre las llamas",
          "Fuego apagado y registrado",
        ],
        said: {
          alert: `Pyro detectó un fuego pequeño en ${zone}. Acercándome con la manta pasiva AEGIS-DRAG.`,
          approaching: "PyroBot arrastra suavemente la manta pasiva sobre las llamas. Usa el paro manual si hace falta.",
          out: "Fuego apagado. Lo registré. Recuerden revisar y acomodar la manta AEGIS-DRAG.",
          stopped: "Motores 4WD detenidos con el paro manual. Sigo vigilando.",
        },
        result: {
          out: "Fuego apagado y registrado con la manta pasiva AEGIS-DRAG.",
          stopped: `Motores 4WD detenidos por ${who}. Pyro sigue vigilando.`,
        },
        sure: "seguro",
        demo: "simulación de demo",
        confidenceLabel: "Confianza IA",
        standoffLabel: "Distancia segura",
        progressLabel: "Progreso de respuesta AEGIS-DRAG",
        stageBadge: {
          alert: "Live",
          approaching: "Acercando",
          smothering: "Sofocando",
          out: "Apagado",
          stopped: "Detenido",
        },
        autoNote: "Manta pasiva AEGIS-DRAG · 0 motores de brazo",
      }
    : {
        heading: `${zone} · Small fire detected`,
        stop: "Manual stop (E-STOP)",
        steps: [
          "Spotted by the on-board AI (≥50% confidence)",
          "PyroBot drove to 1.0 ft (30.5 cm) standoff",
          "AEGIS-DRAG passive fire blanket ready (zero arm motors)",
          "Drags passive fire blanket smoothly across the flames",
          "Fire out and logged",
        ],
        said: {
          alert: `Pyro spotted a small fire at the ${zone.toLowerCase()}. Approaching with the AEGIS-DRAG passive fire blanket.`,
          approaching: "PyroBot is dragging the passive fire blanket across the flames. Hit E-STOP to halt all 4WD motors immediately.",
          out: "Fire's out. I've logged it. Remember to inspect the AEGIS-DRAG fire blanket.",
          stopped: "All 4WD drive motors stopped with E-STOP. I'll keep watching.",
        },
        result: {
          out: "Fire out and logged with the AEGIS-DRAG passive fire blanket.",
          stopped: `4WD motors stopped by ${who}. Pyro keeps watching.`,
        },
        sure: "sure",
        demo: "demo simulation",
        confidenceLabel: "AI confidence",
        standoffLabel: "Safe standoff",
        progressLabel: "AEGIS-DRAG response progress",
        stageBadge: {
          alert: "Live",
          approaching: "Approaching",
          smothering: "Smothering",
          out: "Extinguished",
          stopped: "Halted",
        },
        autoNote: "AEGIS-DRAG passive blanket · zero arm motors",
      };
}

const photo: Record<Stage, string> = {
  alert: "/images/demo-detect.jpg",
  approaching: "/images/demo-confirm.jpg",
  smothering: "/images/demo-smother.jpg",
  out: "/images/demo-smother.jpg",
  stopped: "/images/demo-confirm.jpg",
};

const STAGE_PROGRESS: Record<Stage, number> = {
  alert: 28,
  approaching: 64,
  smothering: 88,
  out: 100,
  stopped: 58,
};

export function FireAlert({
  zone = "grill",
  lang,
  user,
  narrate = false,
  stacked = false,
  recordIncident = false,
  onDone,
}: {
  zone?: ZoneId;
  lang: Lang;
  user: DemoUser;
  /** Read each step aloud. */
  narrate?: boolean;
  /** Photo on top instead of beside the text (for narrow columns). */
  stacked?: boolean;
  /** Only log simulated demo fires into Sample incident history (never in Live mode). */
  recordIncident?: boolean;
  onDone?: (outcome: AlertOutcome) => void;
}) {
  const [stage, setStage] = useState<Stage>("alert");
  const [by, setBy] = useState("Pyro");
  const timers = useRef<number[]>([]);
  const finishedRef = useRef(false);
  const recordIncidentRef = useRef(recordIncident);
  const onDoneRef = useRef(onDone);
  const cardRef = useRef<HTMLDivElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const progressBarRef = useRef<HTMLDivElement | null>(null);
  const confBarRef = useRef<HTMLDivElement | null>(null);
  const resultRef = useRef<HTMLDivElement | null>(null);
  const reducedMotionRef = useRef(false);
  const zoneLabel = lang === "es" ? ZONE_ES[zone] ?? zone : zones.find((z) => z.id === zone)?.name ?? zone;
  const t = strings(lang, zoneLabel, by);

  useEffect(() => {
    recordIncidentRef.current = recordIncident;
  }, [recordIncident]);
  useEffect(() => {
    onDoneRef.current = onDone;
  }, [onDone]);

  useEffect(() => () => timers.current.forEach((id) => window.clearTimeout(id)), []);
  function finish(outcome: AlertOutcome, name: string) {
    if (finishedRef.current) return;
    finishedRef.current = true;
    timers.current.forEach((id) => window.clearTimeout(id));
    timers.current = [];
    setStage(outcome);
    if (recordIncidentRef.current) {
      logLiveFire(zone, outcome, name, CONFIDENCE);
    }
    if (narrate) speak(strings(lang, zoneLabel, name).said[outcome], speechLang(lang));
    onDoneRef.current?.(outcome);
  }

  function advance() {
    if (finishedRef.current) return;
    const name = "Pyro";
    setStage("approaching");
    if (narrate) speak(strings(lang, zoneLabel, name).said.approaching, speechLang(lang));
    timers.current.push(window.setTimeout(() => !finishedRef.current && setStage("smothering"), 1800));
    timers.current.push(window.setTimeout(() => finish("out", name), 3800));
  }

  useEffect(() => {
    if (narrate) speak(t.said.alert, speechLang(lang));
    timers.current.push(window.setTimeout(advance, 1600));
    // Only when the alert first appears.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // GSAP entrance & confidence meter sweep (respects prefers-reduced-motion)
  useEffect(() => {
    const el = cardRef.current;
    if (!el) return;
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    reducedMotionRef.current = reduced;
    if (reduced) return;

    const ctx = gsap.context(() => {
      gsap.fromTo(
        "[data-fa-enter]",
        { opacity: 0, y: 12 },
        {
          opacity: 1,
          y: 0,
          duration: 0.56,
          stagger: 0.05,
          ease: "power3.out",
          clearProps: "transform,opacity",
        },
      );
      if (confBarRef.current) {
        gsap.fromTo(
          confBarRef.current,
          { scaleX: 0 },
          {
            scaleX: CONFIDENCE,
            duration: 0.72,
            ease: "power3.out",
            transformOrigin: "left center",
          },
        );
      }
    }, el);
    return () => ctx.revert();
  }, []);

  const stepDone = (i: number) =>
    stage === "out" ? true : stage === "smothering" ? i < 4 : stage === "approaching" ? i < 3 : i < 2;
  const stepActive = (i: number) =>
    (stage === "alert" && i === 2) || (stage === "approaching" && i === 3) || (stage === "smothering" && i === 3);
  const finished = stage === "out" || stage === "stopped";
  const working = stage === "approaching" || stage === "smothering";
  const progressPct = STAGE_PROGRESS[stage];
  const confidencePct = Math.round(CONFIDENCE * 100);

  // GSAP progress bar, camera cross-settle & outcome reveal on stage change
  useEffect(() => {
    const el = cardRef.current;
    if (!el) return;
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    if (reduced) {
      if (progressBarRef.current) progressBarRef.current.style.width = `${progressPct}%`;
      return;
    }

    const ctx = gsap.context(() => {
      if (progressBarRef.current) {
        gsap.to(progressBarRef.current, {
          width: `${progressPct}%`,
          duration: 0.58,
          ease: "power3.out",
        });
      }
      if (imgRef.current) {
        gsap.fromTo(
          imgRef.current,
          { opacity: 0.72, scale: 1.035 },
          { opacity: 1, scale: 1, duration: 0.48, ease: "power3.out", clearProps: "transform,opacity" },
        );
      }
      if (finished && resultRef.current) {
        gsap.fromTo(
          resultRef.current,
          { opacity: 0, y: 8, scale: 0.985 },
          { opacity: 1, y: 0, scale: 1, duration: 0.42, ease: "power3.out", clearProps: "transform,opacity" },
        );
      }
    }, el);
    return () => ctx.revert();
  }, [stage, progressPct, finished]);

  function handlePointerMove(e: React.PointerEvent<HTMLDivElement>) {
    if (reducedMotionRef.current) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 100;
    const y = ((e.clientY - rect.top) / Math.max(1, rect.height)) * 100;
    e.currentTarget.style.setProperty("--mx", `${x.toFixed(1)}%`);
    e.currentTarget.style.setProperty("--my", `${y.toFixed(1)}%`);
  }

  return (
    <BorderBeam active={stage === "alert" || working} size="md" colorVariant="sunset" theme="dark" strength={0.9} className="rounded-[22px]">
      <div
        ref={cardRef}
        data-specular
        onPointerMove={handlePointerMove}
        className={cn(
          "apple-glass-card overflow-hidden",
          stage === "out"
            ? "border-ok/35"
            : stage === "stopped"
              ? "border-alert/35"
              : "border-ember/35",
        )}
      >
        {/* Subtle volumetric state glow */}
        <div
          aria-hidden="true"
          className={cn(
            "pointer-events-none absolute -right-12 -top-16 h-40 w-64 rounded-full blur-3xl transition-colors duration-500",
            stage === "out"
              ? "bg-ok/15"
              : stage === "stopped"
                ? "bg-alert/15"
                : "bg-ember/20",
          )}
        />

        <div className={cn("relative grid gap-0", !stacked && "sm:grid-cols-[236px_1fr]")}>
          {/* Live optical camera viewport */}
          <div
            className={cn(
              "relative aspect-video overflow-hidden border-b border-white/[0.08] bg-[#080b0e]",
              !stacked && "sm:aspect-auto sm:min-h-[268px] sm:border-b-0 sm:border-r",
            )}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              ref={imgRef}
              key={photo[stage]}
              src={photo[stage]}
              alt=""
              className="absolute inset-0 size-full object-cover"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#02070a]/85 via-[#02070a]/10 to-[#02070a]/35"
            />

            {/* Top-left live/phase badge */}
            <div className="absolute left-3 top-3 flex items-center gap-1.5">
              {stage === "alert" ? (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-ember px-2.5 py-1 text-[11px] font-bold uppercase tracking-[0.05em] text-on-ink shadow-[0_6px_18px_-4px_rgba(252,115,77,0.75)]">
                  <Flame className="size-3" aria-hidden="true" /> {t.stageBadge.alert}
                </span>
              ) : (
                <span
                  className={cn(
                    "obsidian-pill inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold tracking-[0.02em]",
                    stage === "out"
                      ? "border-ok/40 text-ok"
                      : stage === "stopped"
                        ? "border-alert/40 text-alert"
                        : "border-ember/40 text-ember",
                  )}
                >
                  <span
                    aria-hidden="true"
                    className={cn(
                      "size-1.5 rounded-full",
                      stage === "out"
                        ? "bg-ok"
                        : stage === "stopped"
                          ? "bg-alert"
                          : "bg-ember motion-safe:animate-pulse",
                    )}
                  />
                  {t.stageBadge[stage]}
                </span>
              )}
            </div>

            {/* Bottom camera telemetry HUD strip */}
            <div className="absolute inset-x-3 bottom-3 flex items-center justify-between gap-2">
              <span className="obsidian-pill inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-mono text-[11px] font-medium tabular-nums text-ink">
                1.0 ft · 30.5 cm
              </span>
              <span className="obsidian-pill rounded-full px-2 py-1 font-mono text-[11px] font-semibold tabular-nums text-ember">
                {confidencePct}%
              </span>
            </div>
          </div>

          {/* Right telemetry & autonomous step console */}
          <div className="relative space-y-3.5 p-5">
            <div data-fa-enter className="flex items-start gap-3">
              <span
                aria-hidden="true"
                className={cn(
                  "mt-0.5 grid size-9 shrink-0 place-items-center rounded-xl border transition-colors duration-300",
                  stage === "out"
                    ? "border-ok/35 bg-ok-soft text-ok"
                    : stage === "stopped"
                      ? "border-alert/35 bg-alert-soft text-alert"
                      : "border-ember/35 bg-ember-soft text-ember",
                )}
              >
                {stage === "out" ? (
                  <ShieldCheck className="size-4" />
                ) : stage === "stopped" ? (
                  <OctagonX className="size-4" />
                ) : (
                  <Flame className="size-4" />
                )}
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[16px] font-semibold leading-snug tracking-[-0.015em] text-ink">
                  {t.heading}
                </p>
                <p className="mt-0.5 text-[12.5px] tabular-nums text-ink-3">
                  {confidencePct}% {t.sure} · {t.demo}
                </p>
              </div>
            </div>

            {/* Precision Apple Metric Tiles */}
            <div data-fa-enter className="grid grid-cols-2 gap-2.5">
              <div className="apple-metric-tile px-3.5 py-2.5">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-[11.5px] font-medium text-ink-2">{t.confidenceLabel}</span>
                  <span className="font-mono text-[14px] font-bold tabular-nums text-ink">
                    {confidencePct}%
                  </span>
                </div>
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/[0.08]">
                  <div
                    ref={confBarRef}
                    className={cn(
                      "h-full rounded-full transition-colors duration-300",
                      stage === "out" ? "bg-ok" : "bg-ember",
                    )}
                    style={{ width: "100%", transform: `scaleX(${CONFIDENCE})`, transformOrigin: "left center" }}
                  />
                </div>
              </div>

              <div className="apple-metric-tile px-3.5 py-2.5">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-[11.5px] font-medium text-ink-2">{t.standoffLabel}</span>
                  <span className="font-mono text-[14px] font-bold tabular-nums text-ink">1.0 ft</span>
                </div>
                <div
                  role="progressbar"
                  aria-label={t.progressLabel}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={progressPct}
                  className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/[0.08]"
                >
                  <div
                    ref={progressBarRef}
                    className={cn(
                      "h-full rounded-full transition-colors duration-300",
                      stage === "out"
                        ? "bg-ok"
                        : stage === "stopped"
                          ? "bg-alert"
                          : "bg-gradient-to-r from-[#ffb45e] via-[#fc734d] to-[#e8452c]",
                    )}
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
              </div>
            </div>

            {/* Autonomous sequence timeline */}
            <ol
              data-fa-enter
              className="space-y-1 rounded-2xl border border-white/[0.07] bg-app/45 p-2.5 text-[13.5px]"
            >
              {t.steps.map((s, i) => {
                const done = stepDone(i);
                const active = stepActive(i);
                return (
                  <li
                    key={s}
                    className={cn(
                      "flex items-center gap-2.5 rounded-xl px-2.5 py-1.5 transition-colors duration-200",
                      active
                        ? "bg-ember/[0.11] font-medium text-ink"
                        : done
                          ? "text-ink/90"
                          : "text-ink-3",
                    )}
                  >
                    {done ? (
                      <CircleCheck className="size-4 shrink-0 text-ok" aria-hidden="true" />
                    ) : (
                      <CircleDashed
                        aria-hidden="true"
                        className={cn(
                          "size-4 shrink-0",
                          active ? "motion-safe:animate-spin text-ember" : "text-ink-3",
                        )}
                      />
                    )}
                    <span className="leading-snug">{s}</span>
                  </li>
                );
              })}
            </ol>

            {/* Tactile E-STOP Dome or Outcome Banner */}
            {(stage === "alert" || working) && (
              <div data-fa-enter className="flex flex-wrap items-center gap-3 pt-0.5">
                <button
                  type="button"
                  onClick={() => {
                    setBy(user.firstName);
                    finish("stopped", user.firstName);
                  }}
                  className="estop-dome press inline-flex items-center gap-2 rounded-full px-4 py-2 text-[13.5px] font-bold uppercase tracking-[0.04em] text-white"
                >
                  <OctagonX className="size-4" strokeWidth={2.2} aria-hidden="true" /> {t.stop}
                </button>
                <span className="inline-flex items-center gap-1.5 text-[12.5px] text-ink-2">
                  <span className="size-1.5 rounded-full bg-ember motion-safe:animate-pulse" aria-hidden="true" />
                  {t.autoNote}
                </span>
              </div>
            )}

            {finished && (
              <div
                ref={resultRef}
                role="status"
                aria-live="polite"
                className={cn(
                  "apple-metric-tile flex items-center gap-2.5 px-3.5 py-2.5 text-[14px] font-medium",
                  stage === "out"
                    ? "border-ok/35 bg-ok-soft/60 text-ok"
                    : "border-alert/35 bg-alert-soft/60 text-ink",
                )}
              >
                {stage === "out" ? (
                  <CircleCheck className="size-4 shrink-0 text-ok" aria-hidden="true" />
                ) : (
                  <OctagonX className="size-4 shrink-0 text-alert" aria-hidden="true" />
                )}
                <span>{t.result[stage]}</span>
              </div>
            )}
          </div>
        </div>
      </div>
    </BorderBeam>
  );
}
