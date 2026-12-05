"use client";

// Staff training: a fire-safety quiz, one question at a time, with the
// reason after each answer. Can read the questions out loud.

import { useEffect, useRef, useState } from "react";
import gsap from "gsap";
import { ArrowRight, CircleCheck, CircleX, GraduationCap, RotateCcw } from "lucide-react";
import { QUIZ, scoreLine } from "@/lib/training";
import { speak } from "@/lib/use-voice";
import { cn } from "@/lib/utils";

const OPTION_KEYS = ["A", "B", "C", "D"] as const;

export function QuizCard({ lang, narrate }: { lang: "en" | "es"; narrate: boolean }) {
  const [i, setI] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [right, setRight] = useState(0);
  const cardRef = useRef<HTMLDivElement | null>(null);
  const progressBarRef = useRef<HTMLDivElement | null>(null);
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const feedbackRef = useRef<HTMLDivElement | null>(null);
  const accuracyBarRef = useRef<HTMLDivElement | null>(null);
  const reducedMotionRef = useRef(false);
  const es = lang === "es";
  const done = i >= QUIZ.length;
  const q = QUIZ[Math.min(i, QUIZ.length - 1)];
  const voice = es ? "es-US" : "en-US";

  const answeredCount = done ? QUIZ.length : i + (picked !== null ? 1 : 0);
  const progressPct = Math.round((answeredCount / QUIZ.length) * 100);
  const accuracyPct = Math.round((right / QUIZ.length) * 100);

  useEffect(() => {
    if (narrate && !done) speak(`${q.q[lang]} ${q.options[lang].join(". ")}.`, voice);
  }, [i, narrate, done, q, lang, voice]);

  // GSAP initial entrance
  useEffect(() => {
    const el = cardRef.current;
    if (!el) return;
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    reducedMotionRef.current = reduced;
    if (reduced) return;

    const ctx = gsap.context(() => {
      gsap.fromTo(
        el,
        { opacity: 0, y: 12 },
        { opacity: 1, y: 0, duration: 0.52, ease: "power3.out", clearProps: "transform,opacity" },
      );
    }, el);
    return () => ctx.revert();
  }, []);

  // GSAP smooth progress bar fill
  useEffect(() => {
    const bar = progressBarRef.current;
    if (!bar) return;
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    if (reduced) {
      bar.style.width = `${progressPct}%`;
      return;
    }
    const tween = gsap.to(bar, {
      width: `${progressPct}%`,
      duration: 0.48,
      ease: "power3.out",
    });
    return () => {
      tween.kill();
    };
  }, [progressPct]);

  // GSAP step transition for each question or final score panel
  useEffect(() => {
    const body = bodyRef.current;
    if (!body) return;
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    if (reduced) return;

    const ctx = gsap.context(() => {
      gsap.fromTo(
        body,
        { opacity: 0, y: 10 },
        { opacity: 1, y: 0, duration: 0.4, ease: "power3.out", clearProps: "transform,opacity" },
      );
      if (done && accuracyBarRef.current) {
        gsap.fromTo(
          accuracyBarRef.current,
          { scaleX: 0 },
          {
            scaleX: accuracyPct / 100,
            duration: 0.72,
            delay: 0.12,
            ease: "power3.out",
            transformOrigin: "left center",
          },
        );
      }
    }, body);
    return () => ctx.revert();
  }, [i, done, accuracyPct]);

  // GSAP reveal for answer explanation panel
  useEffect(() => {
    if (picked === null || !feedbackRef.current) return;
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    if (reduced) return;

    const tween = gsap.fromTo(
      feedbackRef.current,
      { opacity: 0, y: 8, scale: 0.99 },
      { opacity: 1, y: 0, scale: 1, duration: 0.36, ease: "power3.out", clearProps: "transform,opacity" },
    );
    return () => {
      tween.kill();
    };
  }, [picked]);

  function choose(n: number) {
    if (picked !== null) return;
    setPicked(n);
    const ok = n === q.answer;
    if (ok) setRight((r) => r + 1);
    if (narrate) speak(`${ok ? (es ? "¡Correcto!" : "Correct!") : es ? "No exactamente." : "Not quite."} ${q.why[lang]}`, voice);
  }
  function next() {
    setPicked(null);
    setI((x) => x + 1);
  }
  function restart() {
    setI(0);
    setPicked(null);
    setRight(0);
  }

  function handlePointerMove(e: React.PointerEvent<HTMLDivElement>) {
    if (reducedMotionRef.current) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 100;
    const y = ((e.clientY - rect.top) / Math.max(1, rect.height)) * 100;
    e.currentTarget.style.setProperty("--mx", `${x.toFixed(1)}%`);
    e.currentTarget.style.setProperty("--my", `${y.toFixed(1)}%`);
  }

  const isLastQuestion = i + 1 === QUIZ.length;

  return (
    <div
      ref={cardRef}
      data-specular
      onPointerMove={handlePointerMove}
      className="apple-glass-card max-w-[640px] space-y-4 px-5 py-5"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-14 -top-16 h-40 w-60 rounded-full bg-ember/14 blur-3xl"
      />

      {/* Header + GSAP progress bar */}
      <div className="relative space-y-3">
        <div className="flex items-center gap-3">
          <span
            aria-hidden="true"
            className="grid size-9 shrink-0 place-items-center rounded-xl border border-ember/30 bg-ember-soft text-ember"
          >
            <GraduationCap className="size-4" />
          </span>
          <p className="text-[16.5px] font-semibold tracking-[-0.015em] text-ink">
            {es ? "Capacitación contra incendios" : "Fire-safety training"}
          </p>
          {!done ? (
            <span className="obsidian-pill ml-auto shrink-0 rounded-full px-2.5 py-1 font-mono text-[12px] font-semibold tabular-nums text-ink-2">
              {i + 1} / {QUIZ.length}
            </span>
          ) : (
            <span
              className={cn(
                "obsidian-pill ml-auto shrink-0 rounded-full px-2.5 py-1 font-mono text-[12px] font-semibold tabular-nums",
                accuracyPct >= 70 ? "border-ok/35 text-ok" : "border-ember/35 text-ember",
              )}
            >
              {right} / {QUIZ.length}
            </span>
          )}
        </div>

        <div
          role="progressbar"
          aria-label={es ? "Progreso de la capacitación" : "Training quiz progress"}
          aria-valuemin={0}
          aria-valuemax={QUIZ.length}
          aria-valuenow={answeredCount}
          className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.08]"
        >
          <div
            ref={progressBarRef}
            className={cn(
              "h-full rounded-full transition-colors duration-300",
              done && accuracyPct >= 70
                ? "bg-ok"
                : "bg-gradient-to-r from-[#ffb45e] via-[#fc734d] to-[#e8452c]",
            )}
            style={{ width: `${progressPct}%` }}
          />
        </div>
      </div>

      {/* Body: Question or Score Summary */}
      <div ref={bodyRef} className="relative space-y-4">
        {done ? (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-2.5">
              <div className="apple-metric-tile px-4 py-3">
                <p className="text-[12px] font-medium text-ink-2">{es ? "Puntaje" : "Score"}</p>
                <p className="mt-1.5 text-[26px] font-bold leading-none tracking-[-0.03em] tabular-nums text-ink">
                  {right}
                  <span className="text-[16px] font-medium text-ink-3"> / {QUIZ.length}</span>
                </p>
              </div>
              <div className="apple-metric-tile px-4 py-3">
                <div className="flex items-baseline justify-between gap-2">
                  <p className="text-[12px] font-medium text-ink-2">{es ? "Precisión" : "Accuracy"}</p>
                  <p
                    className={cn(
                      "font-mono text-[16px] font-bold tabular-nums",
                      accuracyPct >= 70 ? "text-ok" : "text-ember",
                    )}
                  >
                    {accuracyPct}%
                  </p>
                </div>
                <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-white/[0.08]">
                  <div
                    ref={accuracyBarRef}
                    className={cn("h-full rounded-full", accuracyPct >= 70 ? "bg-ok" : "bg-ember")}
                    style={{ width: "100%", transform: `scaleX(${accuracyPct / 100})`, transformOrigin: "left center" }}
                  />
                </div>
              </div>
            </div>

            <p
              className="apple-metric-tile px-4 py-3 text-[15px] leading-relaxed text-ink"
              role="status"
              aria-live="polite"
            >
              {scoreLine(lang, right, QUIZ.length)}
            </p>

            <button
              type="button"
              onClick={restart}
              className="ios-cta-primary press inline-flex items-center gap-2 px-4 py-2 text-[13.5px]"
            >
              <RotateCcw className="size-4" aria-hidden="true" /> {es ? "Repetir" : "Take it again"}
            </button>
          </div>
        ) : (
          <>
            <p className="text-[16px] font-semibold leading-snug tracking-[-0.01em] text-ink">
              {q.q[lang]}
            </p>
            <div className="grid gap-2.5">
              {q.options[lang].map((o, n) => {
                const isAnswer = picked !== null && n === q.answer;
                const isWrongPick = picked === n && n !== q.answer;
                return (
                  <button
                    key={`${i}-${n}`}
                    type="button"
                    onClick={() => choose(n)}
                    disabled={picked !== null}
                    className={cn(
                      "apple-metric-tile press group flex w-full items-center gap-3 px-4 py-3 text-left text-[14.5px] font-medium transition-all disabled:cursor-default",
                      isAnswer
                        ? "!border-ok/55 !bg-ok-soft/75 text-ink shadow-[0_10px_28px_-14px_rgba(61,190,139,0.45)]"
                        : isWrongPick
                          ? "!border-ember/55 !bg-ember-soft/75 text-ink"
                          : picked === null
                            ? "text-ink hover:border-white/[0.22]"
                            : "text-ink opacity-45",
                    )}
                  >
                    <span
                      aria-hidden="true"
                      className={cn(
                        "grid size-7 shrink-0 place-items-center rounded-full border font-mono text-[12px] font-semibold transition-colors",
                        isAnswer
                          ? "border-ok/45 bg-ok-soft text-ok"
                          : isWrongPick
                            ? "border-ember/45 bg-ember-soft text-ember"
                            : "border-white/[0.12] bg-white/[0.05] text-ink-2 group-hover:border-white/[0.24] group-hover:text-ink",
                      )}
                    >
                      {isAnswer ? (
                        <CircleCheck className="size-4" />
                      ) : isWrongPick ? (
                        <CircleX className="size-4" />
                      ) : (
                        OPTION_KEYS[n] ?? String(n + 1)
                      )}
                    </span>
                    <span className="leading-snug">{o}</span>
                  </button>
                );
              })}
            </div>
            {picked !== null && (
              <div
                ref={feedbackRef}
                className={cn(
                  "apple-metric-tile space-y-3 px-4 py-3.5",
                  picked === q.answer ? "border-ok/35" : "border-ember/35",
                )}
                role="status"
                aria-live="polite"
              >
                <p className="text-[14.5px] leading-relaxed text-ink">
                  <span className={cn("font-semibold", picked === q.answer ? "text-ok" : "text-ember")}>
                    {picked === q.answer ? (es ? "¡Correcto! " : "Correct! ") : es ? "No exactamente. " : "Not quite. "}
                  </span>
                  {q.why[lang]}
                </p>
                <button
                  type="button"
                  onClick={next}
                  className={cn(
                    "press inline-flex items-center gap-2 px-4 py-2 text-[13.5px]",
                    isLastQuestion ? "ios-cta-flame" : "ios-cta-primary",
                  )}
                >
                  {isLastQuestion ? (es ? "Ver resultado" : "See my score") : es ? "Siguiente" : "Next question"}
                  <ArrowRight className="size-4" aria-hidden="true" />
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
