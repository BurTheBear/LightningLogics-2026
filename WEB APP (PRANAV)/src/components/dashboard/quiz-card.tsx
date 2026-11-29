"use client";

// Staff training: a fire-safety quiz, one question at a time, with the
// reason after each answer. Can read the questions out loud.

import { useEffect, useState } from "react";
import { CircleCheck, CircleX, GraduationCap, RotateCcw } from "lucide-react";
import { QUIZ, scoreLine } from "@/lib/training";
import { speak } from "@/lib/use-voice";
import { cn } from "@/lib/utils";

export function QuizCard({ lang, narrate }: { lang: "en" | "es"; narrate: boolean }) {
  const [i, setI] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [right, setRight] = useState(0);
  const es = lang === "es";
  const done = i >= QUIZ.length;
  const q = QUIZ[Math.min(i, QUIZ.length - 1)];
  const voice = es ? "es-US" : "en-US";

  useEffect(() => {
    if (narrate && !done) speak(`${q.q[lang]} ${q.options[lang].join(". ")}.`, voice);
  }, [i, narrate, done, q, lang, voice]);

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

  return (
    <div className="max-w-[640px] space-y-4 rounded-2xl border border-line px-5 py-4">
      <p className="flex items-center gap-2 text-[16px] font-semibold text-ink">
        <GraduationCap className="size-5 text-ember" /> {es ? "Capacitación contra incendios" : "Fire-safety training"}
        {!done && <span className="ml-auto text-[13px] font-normal tabular-nums text-ink-3">{i + 1} / {QUIZ.length}</span>}
      </p>
      {done ? (
        <div className="space-y-3">
          <p className="text-[15px] text-ink" role="status">{scoreLine(lang, right, QUIZ.length)}</p>
          <button onClick={restart} className="press inline-flex items-center gap-1.5 rounded-full bg-ink px-3.5 py-1.5 text-[13.5px] font-medium text-white hover:bg-[#2c2925]">
            <RotateCcw className="size-4" /> {es ? "Repetir" : "Take it again"}
          </button>
        </div>
      ) : (
        <>
          <p className="text-[15.5px] font-medium text-ink">{q.q[lang]}</p>
          <div className="grid gap-2">
            {q.options[lang].map((o, n) => {
              const isAnswer = picked !== null && n === q.answer;
              const isWrongPick = picked === n && n !== q.answer;
              return (
                <button
                  key={o}
                  onClick={() => choose(n)}
                  disabled={picked !== null}
                  className={cn(
                    "press flex items-center gap-2 rounded-xl border px-4 py-2.5 text-left text-[14.5px] transition-colors",
                    isAnswer ? "border-ok bg-ok-soft text-ink" : isWrongPick ? "border-ember bg-ember-soft text-ink" : "border-line hover:border-[#cdd6e2]",
                    picked !== null && !isAnswer && !isWrongPick && "opacity-60",
                  )}
                >
                  {isAnswer && <CircleCheck className="size-4 shrink-0 text-ok" />}
                  {isWrongPick && <CircleX className="size-4 shrink-0 text-ember" />}
                  {o}
                </button>
              );
            })}
          </div>
          {picked !== null && (
            <div className="space-y-3" role="status">
              <p className="text-[14.5px] text-ink">
                <span className={cn("font-semibold", picked === q.answer ? "text-ok" : "text-ember")}>
                  {picked === q.answer ? (es ? "¡Correcto! " : "Correct! ") : es ? "No exactamente. " : "Not quite. "}
                </span>
                {q.why[lang]}
              </p>
              <button onClick={next} className="press rounded-full bg-ink px-4 py-1.5 text-[13.5px] font-medium text-white hover:bg-[#2c2925]">
                {i + 1 === QUIZ.length ? (es ? "Ver resultado" : "See my score") : es ? "Siguiente" : "Next question"}
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
