"use client";

// A live (simulated) fire alert: what staff see when Pyro spots a small fire.
// Above 20% confidence Pyro drives to an exact 0.25 ft (7.62 cm) camera-to-fire stop so its front
// yellow AEGIS-DRAG fire blanket covers the fire directly (zero arm motors); staff can hit E-STOP anytime.

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import gsap from "gsap";
import {
  ArrowUpRight,
  Check,
  ChevronDown,
  CircleCheck,
  Cpu,
  Flame,
  OctagonX,
  ShieldCheck,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { LiquidMetricNumber } from "@/components/dashboard/liquid-glass";
import {
  GlassProgressBar,
  SPRING_EASE,
  ThermalPulseRing,
  usePointerGlow,
  useReducedMotion,
} from "@/components/dashboard/motion-primitives";
import { zones, type DemoUser, type ZoneId } from "@/lib/demo-data";
import { logLiveFire } from "@/lib/live-events";
import { speechLang, type Lang } from "@/lib/pyro-lang";
import { speak, stopSpeaking } from "@/lib/use-voice";
import { cn } from "@/lib/utils";

export type AlertOutcome = "out" | "stopped";
type Stage = "alert" | "approaching" | "smothering" | AlertOutcome;

const ZONE_ES: Partial<Record<ZoneId, string>> = {
  grill: "Parrilla",
  fryers: "Freidoras",
  prep: "Preparación",
  pass: "Pase",
  dish: "Lavado",
  walkin: "Cámara fría",
};

const CONFIDENCE = 0.96;

const CAMERA_FRAMES = [
  { id: "detect", src: "/images/demo-detect.jpg" },
  { id: "confirm", src: "/images/demo-confirm.jpg" },
  { id: "smother", src: "/images/demo-smother.jpg" },
] as const;

type FrameId = (typeof CAMERA_FRAMES)[number]["id"];

const STAGE_FRAME: Record<Stage, FrameId> = {
  alert: "detect",
  approaching: "confirm",
  smothering: "smother",
  out: "smother",
  stopped: "confirm",
};

const STAGE_STANDOFF: Record<
  Stage,
  { ft: number; ftDecimals: number; cm: number; cmDecimals: number }
> = {
  alert: { ft: 4.8, ftDecimals: 1, cm: 146, cmDecimals: 0 },
  approaching: { ft: 1.4, ftDecimals: 1, cm: 43, cmDecimals: 0 },
  smothering: { ft: 0.25, ftDecimals: 2, cm: 7.62, cmDecimals: 2 },
  out: { ft: 0.25, ftDecimals: 2, cm: 7.62, cmDecimals: 2 },
  stopped: { ft: 2.1, ftDecimals: 1, cm: 64, cmDecimals: 0 },
};

const STAGE_PROGRESS: Record<Stage, number> = {
  alert: 25,
  approaching: 58,
  smothering: 86,
  out: 100,
  stopped: 58,
};

const RETICLE_INSET: Record<Stage, { x: number; y: number }> = {
  alert: { x: 0, y: 0 },
  approaching: { x: 16, y: 12 },
  smothering: { x: 28, y: 20 },
  out: { x: 22, y: 16 },
  stopped: { x: 14, y: 10 },
};

function strings(lang: Lang, zone: string, who: string) {
  return lang === "es"
    ? {
        heading: `${zone} · Fuego pequeño detectado`,
        stop: "Paro manual (E-STOP)",
        steps: [
          "Detectado por la IA a bordo (≥20% de confianza)",
          "PyroBot avanza a 0.25 ft (7.62 cm) cámara-a-fuego",
          "Manta ignífuga amarilla frontal cubre el fuego directamente (0 motores de brazo)",
          "Sofoca las llamas cortando el oxígeno",
          "Fuego apagado y registrado",
        ],
        said: {
          alert: `Pyro detectó un fuego pequeño en ${zone}. Acercándome con la manta pasiva AEGIS-DRAG.`,
          approaching:
            "PyroBot arrastra suavemente la manta pasiva sobre las llamas. Usa el paro manual si hace falta.",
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
        targetLock: {
          alert: "Fijando foco térmico",
          approaching: "Siguiendo objetivo",
          smothering: "Manta sobre llamas",
          out: "Zona despejada",
          stopped: "Tracción detenida",
        },
        autoNote: "Manta pasiva AEGIS-DRAG · 0 motores de brazo",
        mute: "Silenciar",
        muted: "Silenciado",
        muteAria: "Silenciar narración de voz",
        unmuteAria: "Activar narración de voz",
        openStudio: "Abrir UNO Q Studio",
        dismiss: "Cerrar",
        expand: "Ver detalles",
      }
    : {
        heading: `${zone} · Small fire detected`,
        stop: "Manual stop (E-STOP)",
        steps: [
          "Spotted by the on-board AI (≥20% confidence)",
          "PyroBot stopped at 0.25 ft (7.62 cm) camera-to-fire",
          "Front yellow fire blanket covers the fire directly (zero arm motors)",
          "Passive AEGIS-DRAG blanket cuts off oxygen across the flames",
          "Fire out and logged",
        ],
        said: {
          alert: `Pyro spotted a small fire at the ${zone.toLowerCase()}. Approaching with the AEGIS-DRAG passive fire blanket.`,
          approaching:
            "PyroBot is dragging the passive fire blanket across the flames. Hit E-STOP to halt all 4WD motors immediately.",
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
        targetLock: {
          alert: "Acquiring thermal lock",
          approaching: "Closing standoff",
          smothering: "Smothering flames",
          out: "Thermal clear",
          stopped: "Drive halted",
        },
        autoNote: "AEGIS-DRAG passive blanket · zero arm motors",
        mute: "Mute",
        muted: "Muted",
        muteAria: "Mute voice narration",
        unmuteAria: "Unmute voice narration",
        openStudio: "Open UNO Q Studio",
        dismiss: "Dismiss",
        expand: "Details",
      };
}

export function FireAlert({
  zone = "grill",
  lang,
  user,
  narrate = false,
  stacked = false,
  recordIncident = false,
  onDone,
  onDismiss,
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
  /** Optional dismiss handler revealed once resolved. */
  onDismiss?: () => void;
}) {
  const [stage, setStage] = useState<Stage>("alert");
  const [by, setBy] = useState("Pyro");
  const [muted, setMuted] = useState(false);
  const [haltedStep, setHaltedStep] = useState<number>(2);
  const [collapsed, setCollapsed] = useState(false);

  const timers = useRef<number[]>([]);
  const finishedRef = useRef(false);
  const recordIncidentRef = useRef(recordIncident);
  const onDoneRef = useRef(onDone);
  const narrateRef = useRef(narrate);
  const mutedRef = useRef(muted);
  const langRef = useRef(lang);

  const zoneLabel =
    lang === "es"
      ? ZONE_ES[zone] ?? zone
      : zones.find((z) => z.id === zone)?.name ?? zone;
  const zoneLabelRef = useRef(zoneLabel);
  const t = strings(lang, zoneLabel, by);

  const reducedMotion = useReducedMotion();
  const { ref: pointerGlowRef, handlers: pointerGlowHandlers } = usePointerGlow<HTMLDivElement>(true);
  const contentRef = useRef<HTMLDivElement | null>(null);
  const resultRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    recordIncidentRef.current = recordIncident;
  }, [recordIncident]);
  useEffect(() => {
    onDoneRef.current = onDone;
  }, [onDone]);
  useEffect(() => {
    narrateRef.current = narrate;
  }, [narrate]);
  useEffect(() => {
    mutedRef.current = muted;
  }, [muted]);
  useEffect(() => {
    langRef.current = lang;
  }, [lang]);
  useEffect(() => {
    zoneLabelRef.current = zoneLabel;
  }, [zoneLabel]);

  useEffect(
    () => () => timers.current.forEach((id) => window.clearTimeout(id)),
    [],
  );

  function finish(outcome: AlertOutcome, name: string) {
    if (finishedRef.current) return;
    finishedRef.current = true;
    timers.current.forEach((id) => window.clearTimeout(id));
    timers.current = [];
    setStage(outcome);
    if (recordIncidentRef.current) {
      logLiveFire(zone, outcome, name, CONFIDENCE);
    }
    if (narrateRef.current && !mutedRef.current) {
      speak(
        strings(langRef.current, zoneLabelRef.current, name).said[outcome],
        speechLang(langRef.current),
      );
    }
    onDoneRef.current?.(outcome);
  }

  function advance() {
    if (finishedRef.current) return;
    const name = "Pyro";
    setStage("approaching");
    if (narrateRef.current && !mutedRef.current) {
      speak(
        strings(langRef.current, zoneLabelRef.current, name).said.approaching,
        speechLang(langRef.current),
      );
    }
    timers.current.push(
      window.setTimeout(
        () => !finishedRef.current && setStage("smothering"),
        1800,
      ),
    );
    timers.current.push(window.setTimeout(() => finish("out", name), 3800));
  }

  useEffect(() => {
    if (narrate && !mutedRef.current) speak(t.said.alert, speechLang(lang));
    timers.current.push(window.setTimeout(advance, 1600));
    // Only when the alert first appears.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // GPU-only GSAP entrance reveal (respects prefers-reduced-motion)
  useEffect(() => {
    const el = contentRef.current;
    if (!el) return;
    const reduced =
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    if (reduced) return;

    const ctx = gsap.context(() => {
      gsap.fromTo(
        "[data-fa-enter]",
        { opacity: 0, y: 10 },
        {
          opacity: 1,
          y: 0,
          duration: 0.48,
          stagger: 0.045,
          ease: "power3.out",
          force3D: true,
          clearProps: "transform,opacity",
        },
      );
    }, el);
    return () => ctx.revert();
  }, []);

  const finished = stage === "out" || stage === "stopped";
  const working = stage === "approaching" || stage === "smothering";
  const isActive = stage === "alert" || working;

  // Outcome arrival animation on resolution
  useEffect(() => {
    if (!finished || collapsed || reducedMotion) return;
    const el = resultRef.current;
    if (!el) return;

    const ctx = gsap.context(() => {
      gsap.fromTo(
        el,
        { opacity: 0, y: 8, scale: 0.985 },
        {
          opacity: 1,
          y: 0,
          scale: 1,
          duration: 0.4,
          ease: "power3.out",
          force3D: true,
          clearProps: "transform,opacity",
        },
      );
    }, el);
    return () => ctx.revert();
  }, [finished, collapsed, reducedMotion]);

  // Distinct active milestone per stage: alert -> 1, approaching -> 2, smothering -> 3, out -> all done
  const activeMilestoneIndex =
    stage === "alert"
      ? 1
      : stage === "approaching"
        ? 2
        : stage === "smothering"
          ? 3
          : -1;

  const stepDone = (i: number) =>
    stage === "out"
      ? true
      : stage === "stopped"
        ? i < haltedStep
        : i < activeMilestoneIndex;

  const stepActive = (i: number) => isActive && i === activeMilestoneIndex;
  const stepHalted = (i: number) => stage === "stopped" && i === haltedStep;

  const railFraction =
    stage === "out"
      ? 1
      : stage === "stopped"
        ? Math.min(1, haltedStep / 4)
        : Math.min(1, activeMilestoneIndex / 4);

  const progressPct =
    stage === "stopped"
      ? haltedStep <= 1
        ? 25
        : haltedStep === 2
          ? 58
          : 82
      : STAGE_PROGRESS[stage];

  const confidencePct = Math.round(CONFIDENCE * 100);
  const standoff = STAGE_STANDOFF[stage];
  const activeFrame = STAGE_FRAME[stage];
  const reticle = RETICLE_INSET[stage];

  const surfaceToneClass = isActive
    ? "lg-tint-ember"
    : stage === "out"
      ? "lg-tint-ok"
      : "lg-panel";

  const surfaceMetaInk = isActive
    ? "text-[#f2d4cb]"
    : stage === "out"
      ? "text-[#c9ede0]"
      : "text-ink-2";

  function handleToggleMute() {
    setMuted((prev) => {
      const next = !prev;
      mutedRef.current = next;
      if (next) stopSpeaking();
      return next;
    });
  }

  function handleEmergencyStop() {
    const stepAtHalt =
      stage === "smothering" ? 3 : stage === "approaching" ? 2 : 1;
    setHaltedStep(stepAtHalt);
    setBy(user.firstName);
    finish("stopped", user.firstName);
  }

  function handleDismiss() {
    if (onDismiss) {
      onDismiss();
    } else {
      setCollapsed(true);
    }
  }

  // Clean compact resolved bar when dismissed without an external onDismiss handler
  if (finished && collapsed) {
    return (
      <div
        role="status"
        aria-live="polite"
        className={cn(
          "relative flex flex-wrap items-center justify-between gap-3 overflow-hidden rounded-2xl px-4 py-2.5 transition-[background-color,border-color,box-shadow] duration-500 motion-reduce:transition-none",
          stage === "out" ? "lg-tint-ok" : "lg-panel",
        )}
      >
        <span
          aria-hidden="true"
          className={cn(
            "pointer-events-none absolute inset-x-4 top-0 h-px",
            stage === "out"
              ? "bg-gradient-to-r from-transparent via-[#a7f3d0]/60 to-transparent"
              : "bg-gradient-to-r from-transparent via-white/30 to-transparent",
          )}
        />
        <div className="flex min-w-0 items-center gap-2.5">
          {stage === "out" ? (
            <ShieldCheck
              className="size-4 shrink-0 text-[#86efca]"
              aria-hidden="true"
            />
          ) : (
            <OctagonX
              className="size-4 shrink-0 text-[#ff9da0]"
              aria-hidden="true"
            />
          )}
          <span className="truncate text-[13px] font-medium text-ink">
            <strong className="font-semibold">{zoneLabel}</strong> ·{" "}
            {t.result[stage]}
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          <Link
            href="/dashboard/uno-q"
            className="lg-pill inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[12px] font-semibold text-ink"
          >
            {t.openStudio}
            <ArrowUpRight className="size-3 opacity-80" aria-hidden="true" />
          </Link>
          <button
            type="button"
            onClick={() => setCollapsed(false)}
            className="lg-pill inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-1 text-[12px] font-medium text-ink/90 hover:text-ink"
          >
            <span>{t.expand}</span>
            <ChevronDown className="size-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      ref={pointerGlowRef}
      {...pointerGlowHandlers}
      className={cn(
        "relative overflow-hidden rounded-[22px] transition-[background-color,border-color,box-shadow] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none",
        surfaceToneClass,
      )}
    >
      {/* Luminous 1px top specular rim */}
      <span
        aria-hidden="true"
        className={cn(
          "pointer-events-none absolute inset-x-4 top-0 z-20 h-px transition-opacity duration-500 motion-reduce:transition-none",
          isActive
            ? "bg-gradient-to-r from-transparent via-[#ffd4bd]/75 to-transparent"
            : stage === "out"
              ? "bg-gradient-to-r from-transparent via-[#a7f3d0]/70 to-transparent"
              : "bg-gradient-to-r from-transparent via-white/35 to-transparent",
        )}
      />

      {/* Pointer-reactive Liquid Glass specular highlight */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-10 rounded-[inherit]"
        style={{
          background:
            "radial-gradient(460px circle at var(--lx, 50%) var(--ly, 50%), rgba(255, 255, 255, 0.085), transparent 56%)",
          opacity: "var(--lo, 0)",
        }}
      />

      {/* Grounding dark readability veil preserving tinted refractive edges */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-gradient-to-br from-[#060b0f]/28 via-[#060b0f]/46 to-[#04080c]/66"
      />

      {/* Subtle volumetric state glow */}
      <div
        aria-hidden="true"
        className={cn(
          "pointer-events-none absolute -right-12 -top-16 h-44 w-64 rounded-full blur-3xl transition-colors duration-500 motion-reduce:transition-none",
          stage === "out"
            ? "bg-ok/20"
            : stage === "stopped"
              ? "bg-white/[0.06]"
              : "bg-ember/25",
        )}
      />

      <div
        ref={contentRef}
        className={cn(
          "relative z-10 grid gap-0",
          !stacked && "sm:grid-cols-[248px_1fr]",
        )}
      >
        {/* Dual-buffered optical camera feed (zero remount flash) */}
        <div
          className={cn(
            "relative aspect-video overflow-hidden border-b border-white/[0.10] bg-[#060a0e]",
            !stacked &&
              "sm:aspect-auto sm:min-h-[300px] sm:border-b-0 sm:border-r",
          )}
        >
          {CAMERA_FRAMES.map((frame) => {
            const visible = activeFrame === frame.id;
            return (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img
                key={frame.id}
                src={frame.src}
                alt=""
                aria-hidden={!visible}
                className={cn(
                  "absolute inset-0 size-full object-cover will-change-[opacity,transform] transition-[opacity,transform,filter] duration-[420ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none",
                  visible
                    ? "z-[1] scale-100 opacity-100"
                    : "z-0 scale-[1.03] opacity-0 motion-reduce:scale-100",
                  stage === "stopped" && visible && "brightness-[0.82] saturate-[0.68]",
                )}
              />
            );
          })}

          {/* Contrast scrim for HUD readability over camera frames */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-[2] bg-gradient-to-t from-[#02070a]/90 via-[#02070a]/12 to-[#02070a]/50"
          />

          {/* Optical corner-bracket target lock overlay */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-5 z-[3] flex items-center justify-center"
          >
            {/* Top-left bracket */}
            <span
              className={cn(
                "absolute left-0 top-0 size-4 rounded-tl-[5px] border-l-2 border-t-2 will-change-transform transition-[transform,border-color,opacity] duration-[460ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none",
                stage === "out"
                  ? "border-ok/90"
                  : stage === "stopped"
                    ? "border-white/50"
                    : stage === "smothering"
                      ? "border-[#ffb45e]"
                      : "border-ember/95",
              )}
              style={{
                transform: `translate3d(${reticle.x}px, ${reticle.y}px, 0)`,
              }}
            />
            {/* Top-right bracket */}
            <span
              className={cn(
                "absolute right-0 top-0 size-4 rounded-tr-[5px] border-r-2 border-t-2 will-change-transform transition-[transform,border-color,opacity] duration-[460ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none",
                stage === "out"
                  ? "border-ok/90"
                  : stage === "stopped"
                    ? "border-white/50"
                    : stage === "smothering"
                      ? "border-[#ffb45e]"
                      : "border-ember/95",
              )}
              style={{
                transform: `translate3d(${-reticle.x}px, ${reticle.y}px, 0)`,
              }}
            />
            {/* Bottom-left bracket */}
            <span
              className={cn(
                "absolute bottom-0 left-0 size-4 rounded-bl-[5px] border-b-2 border-l-2 will-change-transform transition-[transform,border-color,opacity] duration-[460ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none",
                stage === "out"
                  ? "border-ok/90"
                  : stage === "stopped"
                    ? "border-white/50"
                    : stage === "smothering"
                      ? "border-[#ffb45e]"
                      : "border-ember/95",
              )}
              style={{
                transform: `translate3d(${reticle.x}px, ${-reticle.y}px, 0)`,
              }}
            />
            {/* Bottom-right bracket */}
            <span
              className={cn(
                "absolute bottom-0 right-0 size-4 rounded-br-[5px] border-b-2 border-r-2 will-change-transform transition-[transform,border-color,opacity] duration-[460ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none",
                stage === "out"
                  ? "border-ok/90"
                  : stage === "stopped"
                    ? "border-white/50"
                    : stage === "smothering"
                      ? "border-[#ffb45e]"
                      : "border-ember/95",
              )}
              style={{
                transform: `translate3d(${-reticle.x}px, ${-reticle.y}px, 0)`,
              }}
            />

            {/* Active center optical reticle cue */}
            <span
              className={cn(
                "relative flex items-center justify-center transition-[opacity,transform] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none",
                isActive ? "scale-100 opacity-100" : "scale-75 opacity-0",
              )}
            >
              <span className="size-1.5 rounded-full bg-ember shadow-[0_0_12px_rgba(252,115,77,0.95)]" />
              <span className="absolute h-px w-5 bg-ember/55" />
              <span className="absolute h-5 w-px bg-ember/55" />
            </span>

            {/* Extinguished emerald verification seal */}
            <span
              className={cn(
                "absolute grid size-11 place-items-center rounded-full border border-ok/65 bg-[#051a12]/85 shadow-[0_10px_28px_-6px_rgba(61,190,139,0.55)] backdrop-blur-md transition-[opacity,transform] duration-[380ms] ease-[cubic-bezier(0.22,1.18,0.36,1)] motion-reduce:transition-none",
                stage === "out" ? "scale-100 opacity-100" : "scale-75 opacity-0",
              )}
            >
              <Check className="size-5 text-[#86efca]" strokeWidth={2.8} />
            </span>

            {/* Halted slate lock seal */}
            <span
              className={cn(
                "absolute grid size-10 place-items-center rounded-full border border-white/25 bg-[#0b1015]/85 shadow-[0_10px_24px_-6px_rgba(0,0,0,0.75)] backdrop-blur-md transition-[opacity,transform] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none",
                stage === "stopped"
                  ? "scale-100 opacity-100"
                  : "scale-75 opacity-0",
              )}
            >
              <OctagonX className="size-4 text-[#ff9da0]" strokeWidth={2.2} />
            </span>
          </div>

          {/* Top-left stage status pill (dark text on #FC734D) */}
          <div className="absolute left-3 top-3 z-[4] flex items-center gap-1.5">
            {stage === "alert" ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-ember px-2.5 py-1 text-[11px] font-bold uppercase tracking-[0.05em] text-on-ink shadow-[0_6px_18px_-4px_rgba(252,115,77,0.75)]">
                <Flame className="size-3" aria-hidden="true" />{" "}
                {t.stageBadge.alert}
              </span>
            ) : (
              <span
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold tracking-[0.02em] shadow-[0_6px_16px_-6px_rgba(0,0,0,0.75)] backdrop-blur-md",
                  stage === "out"
                    ? "border-ok/50 bg-[#051811]/85 text-[#86efca]"
                    : stage === "stopped"
                      ? "border-white/25 bg-[#0b1015]/85 text-ink"
                      : "border-ember/45 bg-[#120b09]/85 text-[#ffb8a1]",
                )}
              >
                {stage === "out" ? (
                  <Check
                    className="size-3 shrink-0 text-[#86efca]"
                    strokeWidth={2.8}
                    aria-hidden="true"
                  />
                ) : stage === "stopped" ? (
                  <OctagonX
                    className="size-3 shrink-0 text-[#ff9da0]"
                    aria-hidden="true"
                  />
                ) : (
                  <span
                    aria-hidden="true"
                    className="lg-live-pulse size-1.5 rounded-full bg-ember"
                  />
                )}
                {t.stageBadge[stage]}
              </span>
            )}
          </div>

          {/* Bottom live telemetry HUD pills */}
          <div className="absolute inset-x-3 bottom-3 z-[4] flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-[#050a0e]/82 px-2.5 py-1 font-mono text-[11px] font-medium text-ink shadow-[0_6px_16px_-6px_rgba(0,0,0,0.8)] backdrop-blur-md">
              <LiquidMetricNumber
                value={standoff.ft}
                decimals={standoff.ftDecimals}
                suffix=" ft"
                duration={560}
              />
              <span aria-hidden="true" className="text-white/40">
                ·
              </span>
              <LiquidMetricNumber
                value={standoff.cm}
                decimals={standoff.cmDecimals}
                suffix=" cm"
                duration={560}
                className="text-[#c5cfd7]"
              />
            </span>
            <span
              className={cn(
                "rounded-full border bg-[#050a0e]/82 px-2.5 py-1 font-mono text-[11px] font-semibold tabular-nums shadow-[0_6px_16px_-6px_rgba(0,0,0,0.8)] backdrop-blur-md",
                stage === "out"
                  ? "border-ok/40 text-[#86efca]"
                  : stage === "stopped"
                    ? "border-white/20 text-ink"
                    : "border-ember/40 text-[#ffb8a1]",
              )}
            >
              {confidencePct}%
            </span>
          </div>
        </div>

        {/* Right telemetry, continuous optical rail & command action bar */}
        <div className="relative flex flex-col justify-between space-y-3.5 p-4 sm:p-5">
          {/* Header with ThermalPulseRing alert beacon & optional TTS mute pill */}
          <div data-fa-enter className="flex items-start gap-3">
            <span
              aria-hidden="true"
              className={cn(
                "relative mt-0.5 grid size-10 shrink-0 place-items-center rounded-2xl border transition-colors duration-300 motion-reduce:transition-none",
                stage === "out"
                  ? "border-ok/45 bg-[#07261b]/80 text-[#86efca]"
                  : stage === "stopped"
                    ? "border-white/20 bg-[#1a2026] text-[#ff9da0]"
                    : "border-ember/50 bg-[#2a120d]/85 text-[#ffb8a1]",
              )}
            >
              <ThermalPulseRing active={isActive} tone="ember" />
              {stage === "out" ? (
                <ShieldCheck className="relative z-10 size-4.5" />
              ) : stage === "stopped" ? (
                <OctagonX className="relative z-10 size-4.5" />
              ) : (
                <Flame className="relative z-10 size-4.5" />
              )}
            </span>

            <div className="min-w-0 flex-1">
              <div className="flex items-start justify-between gap-2">
                <p className="text-[16px] font-bold leading-snug tracking-[-0.02em] text-ink">
                  {t.heading}
                </p>

                {narrate && (
                  <button
                    type="button"
                    onClick={handleToggleMute}
                    aria-pressed={muted}
                    aria-label={muted ? t.unmuteAria : t.muteAria}
                    className={cn(
                      "lg-pill inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full px-2.5 py-1 text-[11.5px] font-semibold",
                      muted ? "text-ink/80" : "text-ink",
                    )}
                  >
                    {muted ? (
                      <VolumeX className="size-3.5" aria-hidden="true" />
                    ) : (
                      <Volume2 className="size-3.5" aria-hidden="true" />
                    )}
                    <span className="hidden sm:inline">
                      {muted ? t.muted : t.mute}
                    </span>
                  </button>
                )}
              </div>

              <p
                className={cn(
                  "mt-0.5 text-[12.5px] font-medium tabular-nums transition-colors duration-300",
                  surfaceMetaInk,
                )}
              >
                {confidencePct}% {t.sure} · {t.targetLock[stage]} · {t.demo}
              </p>
            </div>
          </div>

          {/* Dynamic GPU Telemetry Tiles */}
          <div data-fa-enter className="grid grid-cols-2 gap-2.5">
            <div className="lg-well bg-[#050a0e]/75 px-3.5 py-2.5">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-[11.5px] font-medium text-[#cdd6de]">
                  {t.confidenceLabel}
                </span>
                <LiquidMetricNumber
                  value={confidencePct}
                  suffix="%"
                  duration={480}
                  className="font-mono text-[14px] font-bold text-ink"
                />
              </div>
              <GlassProgressBar
                progress={confidencePct}
                tone={
                  stage === "out"
                    ? "ok"
                    : stage === "stopped"
                      ? "brand"
                      : "ember"
                }
                label={t.confidenceLabel}
                className="mt-2 h-1.5"
              />
            </div>

            <div className="lg-well bg-[#050a0e]/75 px-3.5 py-2.5">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-[11.5px] font-medium text-[#cdd6de]">
                  {t.standoffLabel}
                </span>
                <LiquidMetricNumber
                  value={standoff.ft}
                  decimals={standoff.ftDecimals}
                  suffix=" ft"
                  duration={560}
                  className="font-mono text-[14px] font-bold text-ink"
                />
              </div>
              <GlassProgressBar
                progress={progressPct}
                tone={
                  stage === "out"
                    ? "ok"
                    : stage === "stopped"
                      ? "alert"
                      : "ember"
                }
                label={t.progressLabel}
                className="mt-2 h-1.5"
              />
            </div>
          </div>

          {/* Continuous Optical Timeline Rail with Spring Check Arrivals */}
          <div data-fa-enter className="lg-well bg-[#050a0e]/72 p-2.5">
            <ol className="relative space-y-1 text-[13px]">
              {/* Vertical rail track + GPU scaleY active fill aligned at node center (18px) */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute bottom-3.5 left-[17px] top-3.5 w-[2px] overflow-hidden rounded-full bg-white/[0.11]"
              >
                <div
                  className={cn(
                    "h-full w-full origin-top rounded-full will-change-transform",
                    stage === "out"
                      ? "bg-ok"
                      : stage === "stopped"
                        ? "bg-alert/80"
                        : "bg-gradient-to-b from-[#3dbe8b] via-[#fc734d] to-[#ffb45e]",
                  )}
                  style={{
                    transform: `scaleY(${railFraction})`,
                    transition: reducedMotion
                      ? "none"
                      : `transform 520ms ${SPRING_EASE}`,
                  }}
                />
              </div>

              {t.steps.map((s, i) => {
                const done = stepDone(i);
                const active = stepActive(i);
                const halted = stepHalted(i);
                const upcoming = !done && !active && !halted;

                return (
                  <li
                    key={s}
                    className={cn(
                      "relative flex items-center gap-3 rounded-xl px-2 py-1.5 transition-colors duration-200 motion-reduce:transition-none",
                      active
                        ? "bg-ember/[0.14] font-semibold text-ink ring-1 ring-inset ring-ember/30"
                        : halted
                          ? "bg-alert/[0.14] font-medium text-ink ring-1 ring-inset ring-alert/35"
                          : done
                            ? "text-ink"
                            : "text-[#b6c0c9]",
                    )}
                  >
                    {/* Optical Milestone Node */}
                    <span
                      aria-hidden="true"
                      className={cn(
                        "relative z-10 grid size-5 shrink-0 place-items-center rounded-full border transition-colors duration-300 motion-reduce:transition-none",
                        done
                          ? "border-ok/70 bg-[#07261b] text-[#86efca] shadow-[0_0_12px_-2px_rgba(61,190,139,0.55)]"
                          : active
                            ? "border-ember bg-[#2a120d] shadow-[0_0_14px_-2px_rgba(252,115,77,0.75)]"
                            : halted
                              ? "border-alert/75 bg-[#2a0f12] text-[#ff9da0]"
                              : "border-white/20 bg-[#0b1116]",
                      )}
                    >
                      {/* Done: spring check arrival */}
                      <span
                        className={cn(
                          "absolute inset-0 grid place-items-center transition-[transform,opacity] duration-300 ease-[cubic-bezier(0.22,1.18,0.36,1)] motion-reduce:transition-none",
                          done
                            ? "scale-100 opacity-100"
                            : "scale-50 opacity-0",
                        )}
                      >
                        <Check className="size-3" strokeWidth={2.9} />
                      </span>

                      {/* Active: luminous optical beacon dot */}
                      <span
                        className={cn(
                          "absolute inset-0 grid place-items-center transition-[transform,opacity] duration-250 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none",
                          active
                            ? "scale-100 opacity-100"
                            : "scale-50 opacity-0",
                        )}
                      >
                        <span className="lg-live-pulse size-2 rounded-full bg-ember" />
                      </span>

                      {/* Halted: stopped node */}
                      <span
                        className={cn(
                          "absolute inset-0 grid place-items-center transition-[transform,opacity] duration-250 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none",
                          halted
                            ? "scale-100 opacity-100"
                            : "scale-50 opacity-0",
                        )}
                      >
                        <OctagonX className="size-3" strokeWidth={2.4} />
                      </span>

                      {/* Upcoming: quiet recessed core */}
                      <span
                        className={cn(
                          "size-1.5 rounded-full bg-white/30 transition-opacity duration-200",
                          upcoming ? "opacity-100" : "opacity-0",
                        )}
                      />
                    </span>

                    <span className="leading-snug">{s}</span>
                  </li>
                );
              })}
            </ol>
          </div>

          {/* Command-Grade Operator Action Bar */}
          {isActive && (
            <div data-fa-enter className="space-y-2 pt-0.5">
              {/* Recessed physical crimson glass E-STOP housing */}
              <div className="rounded-[18px] bg-[#04080c]/75 p-1.5 ring-1 ring-inset ring-white/[0.09] shadow-[inset_0_2px_6px_rgba(0,0,0,0.68)]">
                <button
                  type="button"
                  onClick={handleEmergencyStop}
                  className="estop-dome flex w-full cursor-pointer items-center justify-center gap-2.5 rounded-[13px] px-4 py-3 text-[13.5px] font-extrabold uppercase tracking-[0.055em] text-white transition-[transform,filter,box-shadow] duration-[90ms] active:scale-[0.985] motion-reduce:transition-none"
                >
                  <OctagonX
                    className="size-[18px] shrink-0"
                    strokeWidth={2.4}
                    aria-hidden="true"
                  />
                  <span>{t.stop}</span>
                </button>
              </div>

              <div
                className={cn(
                  "flex items-center justify-center gap-2 text-[12px] font-medium",
                  surfaceMetaInk,
                )}
              >
                <span
                  aria-hidden="true"
                  className="lg-live-pulse size-1.5 shrink-0 rounded-full bg-ember"
                />
                <span>{t.autoNote}</span>
              </div>
            </div>
          )}

          {/* Resolved Outcome Banner & Crisp Liquid Glass Secondary Actions */}
          {finished && (
            <div ref={resultRef} className="space-y-2.5 pt-0.5">
              <div
                role="status"
                aria-live="polite"
                className={cn(
                  "lg-well flex items-center gap-2.5 px-3.5 py-2.5 text-[13.5px] font-medium text-ink",
                  stage === "out"
                    ? "border-ok/40 bg-[#051a12]/78"
                    : "border-white/15 bg-[#0c1116]/85",
                )}
              >
                {stage === "out" ? (
                  <CircleCheck
                    className="size-4 shrink-0 text-[#86efca]"
                    aria-hidden="true"
                  />
                ) : (
                  <OctagonX
                    className="size-4 shrink-0 text-[#ff9da0]"
                    aria-hidden="true"
                  />
                )}
                <span className="leading-snug">{t.result[stage]}</span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Link
                  href="/dashboard/uno-q"
                  className="lg-pill lg-specular-sweep inline-flex min-w-[175px] flex-1 items-center justify-center gap-2 rounded-full px-4 py-2 text-[13px] font-semibold text-ink"
                >
                  <Cpu
                    className="size-3.5 shrink-0 text-[#7dd3fc]"
                    aria-hidden="true"
                  />
                  <span>{t.openStudio}</span>
                  <ArrowUpRight
                    className="size-3.5 shrink-0 text-ink/75"
                    aria-hidden="true"
                  />
                </Link>

                <button
                  type="button"
                  onClick={handleDismiss}
                  className="lg-pill inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-full px-3.5 py-2 text-[13px] font-semibold text-ink/90 hover:text-ink"
                >
                  <X className="size-3.5" aria-hidden="true" />
                  <span>{t.dismiss}</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
