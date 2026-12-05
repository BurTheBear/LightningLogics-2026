"use client";

// Staff training: a fire-safety quiz, one question at a time, with the
// reason after each answer. Can read the questions out loud.

import { useCallback, useEffect, useRef, useState } from "react";
import gsap from "gsap";
import { ArrowRight, Award, CircleCheck, CircleX, GraduationCap, RotateCcw } from "lucide-react";
import { LiquidMetricNumber } from "@/components/dashboard/liquid-glass";
import { GlassProgressBar, ThermalPulseRing, useReducedMotion } from "@/components/dashboard/motion-primitives";
import { QUIZ, scoreLine } from "@/lib/training";
import { speak } from "@/lib/use-voice";
import { cn } from "@/lib/utils";

const OPTION_KEYS = ["A", "B", "C", "D"] as const;

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
  if (target.isContentEditable) return true;
  return Boolean(target.closest('[contenteditable="true"], [role="textbox"], [role="combobox"]'));
}

export function QuizCard({ lang, narrate }: { lang: "en" | "es"; narrate: boolean }) {
  const [i, setI] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [right, setRight] = useState(0);
  const [scoreRevealed, setScoreRevealed] = useState(false);

  const cardRef = useRef<HTMLDivElement | null>(null);
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const feedbackRef = useRef<HTMLDivElement | null>(null);
  const celebrationRef = useRef<HTMLDivElement | null>(null);

  const reducedMotion = useReducedMotion();
  const es = lang === "es";
  const done = i >= QUIZ.length;
  const q = QUIZ[Math.min(i, QUIZ.length - 1)];
  const voice = es ? "es-US" : "en-US";

  const answeredCount = done ? QUIZ.length : i + (picked !== null ? 1 : 0);
  const progressPct = Math.round((answeredCount / QUIZ.length) * 100);
  const accuracyPct = Math.round((right / QUIZ.length) * 100);
  const isPassing = accuracyPct >= 70;
  const isLastQuestion = i + 1 === QUIZ.length;

  useEffect(() => {
    if (narrate && !done) speak(`${q.q[lang]} ${q.options[lang].join(". ")}.`, voice);
  }, [i, narrate, done, q, lang, voice]);

  // Trigger count-up on completion via rAF so LiquidMetricNumber animates smoothly from 0
  useEffect(() => {
    if (!done) return;
    const frame = window.requestAnimationFrame(() => setScoreRevealed(true));
    return () => window.cancelAnimationFrame(frame);
  }, [done]);

  // GPU-only initial card entrance
  useEffect(() => {
    const el = cardRef.current;
    if (!el || reducedMotion) return;

    const ctx = gsap.context(() => {
      gsap.fromTo(
        el,
        { opacity: 0, y: 12 },
        { opacity: 1, y: 0, duration: 0.48, ease: "power3.out", force3D: true, clearProps: "transform,opacity" },
      );
    }, el);
    return () => ctx.revert();
  }, [reducedMotion]);

  // Step transition for each question or final score celebration
  useEffect(() => {
    const body = bodyRef.current;
    if (!body || reducedMotion) return;

    const ctx = gsap.context(() => {
      gsap.fromTo(
        body,
        { opacity: 0, y: 8 },
        { opacity: 1, y: 0, duration: 0.36, ease: "power3.out", force3D: true, clearProps: "transform,opacity" },
      );
      if (done && celebrationRef.current) {
        gsap.fromTo(
          celebrationRef.current,
          { scale: 0.84, opacity: 0 },
          {
            scale: 1,
            opacity: 1,
            duration: 0.52,
            delay: 0.08,
            ease: "back.out(1.8)",
            force3D: true,
            clearProps: "transform,opacity",
          },
        );
      }
    }, body);
    return () => ctx.revert();
  }, [i, done, reducedMotion]);

  // Crisp spring feedback on answer selection & explanation reveal
  useEffect(() => {
    if (picked === null || reducedMotion) return;
    const body = bodyRef.current;
    if (!body) return;

    const ctx = gsap.context(() => {
      const selected = body.querySelector<HTMLElement>("[data-selected-option='true']");
      if (selected) {
        gsap.fromTo(
          selected,
          { scale: 0.985 },
          { scale: 1, duration: 0.34, ease: "back.out(2.1)", force3D: true, clearProps: "transform" },
        );
      }
      if (feedbackRef.current) {
        gsap.fromTo(
          feedbackRef.current,
          { opacity: 0, y: 10, scale: 0.985 },
          {
            opacity: 1,
            y: 0,
            scale: 1,
            duration: 0.38,
            ease: "back.out(1.45)",
            force3D: true,
            clearProps: "transform,opacity",
          },
        );
      }
    }, body);
    return () => ctx.revert();
  }, [picked, reducedMotion]);

  const choose = useCallback(
    (n: number) => {
      if (done || picked !== null || n < 0 || n >= q.options[lang].length) return;
      setPicked(n);
      const ok = n === q.answer;
      if (ok) setRight((r) => r + 1);
      if (narrate) {
        speak(`${ok ? (es ? "¡Correcto!" : "Correct!") : es ? "No exactamente." : "Not quite."} ${q.why[lang]}`, voice);
      }
    },
    [done, picked, q, lang, narrate, es, voice],
  );

  const next = useCallback(() => {
    setPicked(null);
    setI((x) => x + 1);
  }, []);

  const restart = useCallback(() => {
    setScoreRevealed(false);
    setI(0);
    setPicked(null);
    setRight(0);
  }, []);

  // Real keyboard shortcuts: A-D / 1-4 to pick an option, Enter for Next or Restart
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
      if (isTypingTarget(e.target)) return;

      const card = cardRef.current;
      if (!card) return;

      // If multiple quizzes exist in chat history, only the focused or latest card handles document shortcuts
      const activeEl = document.activeElement;
      const focusInsideCard = Boolean(activeEl && card.contains(activeEl));
      if (!focusInsideCard) {
        const cards = document.querySelectorAll<HTMLElement>("[data-quiz-card]");
        if (cards.length > 1 && cards[cards.length - 1] !== card) return;
      }

      if (e.key === "Enter") {
        // Avoid double-triggering focused buttons or hijacking external buttons/links
        if (e.target instanceof HTMLElement && e.target.closest("button, a, [role='button']")) return;
        if (done) {
          e.preventDefault();
          restart();
        } else if (picked !== null) {
          e.preventDefault();
          next();
        }
        return;
      }

      if (done || picked !== null) return;

      const key = e.key.toUpperCase();
      let optionIdx = OPTION_KEYS.indexOf(key as (typeof OPTION_KEYS)[number]);
      if (optionIdx < 0 && key >= "1" && key <= "4") {
        optionIdx = Number(key) - 1;
      }
      if (optionIdx >= 0 && optionIdx < q.options[lang].length) {
        e.preventDefault();
        choose(optionIdx);
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [done, picked, q, lang, choose, next, restart]);

  const optionCount = q.options[lang].length;
  const maxLetter = OPTION_KEYS[Math.min(optionCount - 1, OPTION_KEYS.length - 1)] ?? "C";
  const showAnimatedScore = scoreRevealed || reducedMotion;

  return (
    <div ref={cardRef} data-quiz-card className="lg-panel max-w-[640px] overflow-hidden">
      {/* Header + GPU GlassProgressBar */}
      <div className="space-y-3 border-b border-white/[0.08] px-5 pb-4 pt-5">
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
            <span className="lg-pill ml-auto shrink-0 rounded-full px-2.5 py-1 font-mono text-[12px] font-semibold tabular-nums text-ink-2">
              {i + 1} / {QUIZ.length}
            </span>
          ) : (
            <span
              className={cn(
                "lg-pill ml-auto shrink-0 rounded-full px-2.5 py-1 font-mono text-[12px] font-semibold tabular-nums",
                isPassing ? "border-ok/40 bg-ok/[0.15] text-[#7ee8be]" : "border-ember/45 bg-ember/[0.16] text-[#ffb097]",
              )}
            >
              {right} / {QUIZ.length}
            </span>
          )}
        </div>

        <GlassProgressBar
          progress={progressPct}
          tone={done && isPassing ? "ok" : "ember"}
          label={es ? "Progreso de la capacitación" : "Training quiz progress"}
        />
      </div>

      {/* Body: Question or Completion Celebration */}
      <div ref={bodyRef} className="space-y-4 px-5 py-4">
        {done ? (
          <div className="space-y-4">
            {/* Celebration banner */}
            <div className="flex items-center gap-3.5">
              <div
                ref={celebrationRef}
                className={cn(
                  "relative grid size-11 shrink-0 place-items-center rounded-full border",
                  isPassing
                    ? "border-ok/40 bg-ok/[0.15] text-ok"
                    : "border-ember/40 bg-ember/[0.15] text-ember",
                )}
              >
                <ThermalPulseRing active={isPassing} tone="ok" />
                <Award className="relative z-10 size-5" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <p className="text-[15.5px] font-semibold tracking-[-0.01em] text-ink">
                  {accuracyPct === 100
                    ? es
                      ? "Puntuación perfecta"
                      : "Perfect score"
                    : isPassing
                      ? es
                        ? "Capacitación completada"
                        : "Training complete"
                      : es
                        ? "Repaso recomendado"
                        : "Quick refresher recommended"}
                </p>
                <p className="mt-0.5 text-[13.5px] leading-snug text-ink-2" role="status" aria-live="polite">
                  {scoreLine(lang, right, QUIZ.length)}
                </p>
              </div>
            </div>

            {/* Recessed hairline-divided score strip */}
            <dl className="lg-well grid grid-cols-2 divide-x divide-white/[0.08] overflow-hidden">
              <div className="px-4 py-3.5">
                <dt className="text-[12px] font-medium text-ink-2">{es ? "Puntaje" : "Score"}</dt>
                <dd className="mt-1.5 text-[26px] font-bold leading-none tracking-[-0.03em] tabular-nums text-ink">
                  <LiquidMetricNumber value={showAnimatedScore ? right : 0} duration={560} />
                  <span className="text-[16px] font-medium text-ink-3"> / {QUIZ.length}</span>
                </dd>
              </div>
              <div className="px-4 py-3.5">
                <div className="flex items-baseline justify-between gap-2">
                  <dt className="text-[12px] font-medium text-ink-2">{es ? "Precisión" : "Accuracy"}</dt>
                  <dd
                    className={cn(
                      "font-mono text-[16px] font-bold tabular-nums",
                      isPassing ? "text-ok" : "text-ember",
                    )}
                  >
                    <LiquidMetricNumber
                      value={showAnimatedScore ? accuracyPct : 0}
                      suffix="%"
                      duration={620}
                    />
                  </dd>
                </div>
                <GlassProgressBar
                  progress={showAnimatedScore ? accuracyPct : 0}
                  tone={isPassing ? "ok" : "ember"}
                  label={es ? "Precisión" : "Accuracy"}
                  className="mt-3 h-1.5"
                />
              </div>
            </dl>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.08] pt-3.5">
              <button
                type="button"
                onClick={restart}
                className="ios-cta-primary press inline-flex items-center gap-2 px-4 py-2 text-[13.5px]"
              >
                <RotateCcw className="size-4" aria-hidden="true" />
                <span>{es ? "Repetir" : "Take it again"}</span>
              </button>
              <span className="hidden font-mono text-[11.5px] text-ink-3 sm:inline">
                {es ? "Pulsa Enter para repetir" : "Press Enter to restart"}
              </span>
            </div>
          </div>
        ) : (
          <>
            <div className="flex items-baseline justify-between gap-3">
              <p className="text-[16px] font-semibold leading-snug tracking-[-0.01em] text-ink">
                {q.q[lang]}
              </p>
              {picked === null && (
                <span className="hidden shrink-0 font-mono text-[11px] text-ink-3 sm:inline">
                  A–{maxLetter} / 1–{optionCount}
                </span>
              )}
            </div>

            {/* Single recessed well with hairline dividers — zero box-in-box clutter */}
            <div className="lg-well divide-y divide-white/[0.08] overflow-hidden">
              {q.options[lang].map((o, n) => {
                const isAnswer = picked !== null && n === q.answer;
                const isWrongPick = picked === n && n !== q.answer;
                const isPicked = picked === n;
                const keycap = OPTION_KEYS[n] ?? String(n + 1);
                return (
                  <button
                    key={`${i}-${n}`}
                    type="button"
                    data-selected-option={isPicked ? "true" : undefined}
                    onClick={() => choose(n)}
                    disabled={picked !== null}
                    className={cn(
                      "group flex w-full items-center gap-3 px-4 py-3 text-left text-[14.5px] font-medium transition-colors duration-200 disabled:cursor-default",
                      isAnswer
                        ? "bg-ok/[0.14] text-ink"
                        : isWrongPick
                          ? "bg-ember/[0.15] text-ink"
                          : picked === null
                            ? "cursor-pointer bg-transparent text-ink hover:bg-white/[0.05] active:bg-white/[0.08]"
                            : "bg-transparent text-ink opacity-45",
                    )}
                  >
                    <kbd
                      aria-hidden="true"
                      className={cn(
                        "grid size-7 shrink-0 place-items-center rounded-full border font-mono text-[12px] font-semibold transition-colors duration-200",
                        isAnswer
                          ? "border-ok/50 bg-ok/[0.18] text-ok"
                          : isWrongPick
                            ? "border-ember/50 bg-ember/[0.18] text-ember"
                            : "border-white/[0.14] bg-white/[0.06] text-ink-2 group-hover:border-white/[0.26] group-hover:text-ink",
                      )}
                    >
                      {isAnswer ? (
                        <CircleCheck className="size-4" />
                      ) : isWrongPick ? (
                        <CircleX className="size-4" />
                      ) : (
                        keycap
                      )}
                    </kbd>
                    <span className="leading-snug">{o}</span>
                  </button>
                );
              })}
            </div>

            {picked !== null && (
              <div
                ref={feedbackRef}
                className={cn(
                  "space-y-3 rounded-2xl border px-4 py-3.5",
                  picked === q.answer
                    ? "border-ok/35 bg-ok/[0.08]"
                    : "border-ember/35 bg-ember/[0.09]",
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
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={next}
                    className={cn(
                      "press inline-flex items-center gap-2 px-4 py-2 text-[13.5px]",
                      isLastQuestion ? "ios-cta-flame" : "ios-cta-primary",
                    )}
                  >
                    <span>
                      {isLastQuestion ? (es ? "Ver resultado" : "See my score") : es ? "Siguiente" : "Next question"}
                    </span>
                    <ArrowRight className="size-4" aria-hidden="true" />
                  </button>
                  <span className="hidden font-mono text-[11.5px] text-ink-3 sm:inline">
                    {es ? "Enter ↵" : "Enter ↵"}
                  </span>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

