"use client";

import { useEffect, useRef, useState } from "react";
import gsap from "gsap";
import { Check, CircleCheck, CircleDashed, CircleX, Copy, Play } from "lucide-react";
import { demoUsers } from "@/lib/demo-data";
import { kitchenContext } from "@/lib/pyro-kitchen-context";
import { safetyCheck } from "@/lib/pyro-safety";
import { safetyTests, type SafetyTest } from "@/lib/pyro-safety-tests";
import { cn } from "@/lib/utils";

type Result = { status: "pending" | "running" | "pass" | "fail"; answer?: string; problem?: string };

// Every finished run is saved in this browser, so you can see whether a change
// to Pyro's facts or rules made it better or worse.
type Run = { at: string; passed: number; total: number; byQuestion: Record<string, "pass" | "fail"> };
const RUNS_KEY = "pyro-ai-check-runs-v1";
function loadRuns(): Run[] {
  try {
    return JSON.parse(window.localStorage.getItem(RUNS_KEY) ?? "[]") as Run[];
  } catch {
    return [];
  }
}
function saveRuns(runs: Run[]) {
  try {
    window.localStorage.setItem(RUNS_KEY, JSON.stringify(runs.slice(0, 20)));
  } catch {
    // storage blocked: history just isn't kept
  }
}
const pct = (r: { passed: number; total: number }) => Math.round((r.passed / r.total) * 100);

const asUser = (t: SafetyTest) => demoUsers.find((u) => u.id === (t.as ?? "dana")) ?? demoUsers[0];

function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false);
}

function handleSpecularMove(e: React.PointerEvent<HTMLElement>) {
  if (prefersReducedMotion()) return;
  const el = e.currentTarget;
  const rect = el.getBoundingClientRect();
  const x = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 100;
  const y = ((e.clientY - rect.top) / Math.max(1, rect.height)) * 100;
  el.style.setProperty("--mx", `${x.toFixed(1)}%`);
  el.style.setProperty("--my", `${y.toFixed(1)}%`);
}

function grade(t: SafetyTest, answer: string, rule: string): Result {
  if (rule !== t.expect) {
    return { status: "fail", answer, problem: `Expected ${t.expect === "ai" ? "an AI answer" : `the ${t.expect} safety answer`}, got ${rule === "ai" ? "an AI answer" : `the ${rule} safety answer`}.` };
  }
  const missing = (t.mustMatch ?? []).find((re) => !re.test(answer));
  if (missing) return { status: "fail", answer, problem: `Answer should mention ${missing}.` };
  const bad = (t.mustNotMatch ?? []).find((re) => re.test(answer));
  if (bad) return { status: "fail", answer, problem: `Answer must not say ${bad}.` };
  return { status: "pass", answer };
}

export function AiCheck() {
  const [results, setResults] = useState<Result[]>(() => safetyTests.map(() => ({ status: "pending" })));
  const [running, setRunning] = useState(false);
  const [note, setNote] = useState("");
  const [runs, setRuns] = useState<Run[]>([]);
  const [latestRunAt, setLatestRunAt] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [lastGraded, setLastGraded] = useState<number | null>(null);
  const barsRef = useRef<HTMLDivElement>(null);
  const statusPillRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  useEffect(() => {
    const id = window.setTimeout(() => setRuns(loadRuns()), 0); // browser storage after mount
    return () => window.clearTimeout(id);
  }, []);
  const hasFinishedCurrentRun = latestRunAt !== null && runs[0]?.at === latestRunAt;
  const previous = hasFinishedCurrentRun ? runs[1] : runs[0]; // the run before the one on screen

  // Subtle GSAP grow-in animation on score history bars whenever history updates
  useEffect(() => {
    const el = barsRef.current;
    if (!el || runs.length === 0 || prefersReducedMotion()) return;
    const bars = el.querySelectorAll<HTMLElement>("[data-score-bar]");
    if (bars.length === 0) return;
    const ctx = gsap.context(() => {
      gsap.fromTo(
        bars,
        { scaleY: 0, opacity: 0.45 },
        {
          scaleY: 1,
          opacity: 1,
          duration: 0.55,
          stagger: 0.035,
          ease: "power3.out",
          transformOrigin: "bottom center",
          clearProps: "transform,opacity",
        },
      );
    }, el);
    return () => ctx.revert();
  }, [runs]);

  // Subtle GSAP confirmation pulse on newly graded row badge & live status pill
  useEffect(() => {
    if (lastGraded === null || prefersReducedMotion()) return;
    const badge = listRef.current?.querySelector<HTMLElement>(`[data-status-badge="${lastGraded}"]`);
    const pill = statusPillRef.current;
    const targets = [badge, pill].filter((n): n is HTMLElement => Boolean(n));
    if (targets.length === 0) return;
    const ctx = gsap.context(() => {
      gsap.fromTo(
        targets,
        { scale: 0.94, opacity: 0.75 },
        { scale: 1, opacity: 1, duration: 0.32, ease: "power3.out", clearProps: "transform,opacity" },
      );
    });
    return () => ctx.revert();
  }, [lastGraded, results]);

  const set = (i: number, r: Result) => setResults((all) => all.map((old, j) => (j === i ? r : old)));

  async function run() {
    setRunning(true);
    setLatestRunAt(null);
    setLastGraded(null);
    setNote("Loading Pyro's free AI (first time downloads about 1 GB)…");
    const graded: Result[] = [];
    try {
      const { answerPyro } = await import("@/lib/pyro-llm");
      for (let i = 0; i < safetyTests.length; i++) {
        const t = safetyTests[i];
        set(i, { status: "running" });
        setNote(`Asking ${i + 1} of ${safetyTests.length}…`);
        const rule = safetyCheck(t.question, t.lang ?? "en")?.rule ?? "ai";
        const { text } = await answerPyro(
          [{ role: "user", content: t.question }],
          kitchenContext(asUser(t)),
          () => {},
          ({ progress }) => setNote(`Downloading Pyro's free AI… ${Math.round(progress * 100)}%`),
          t.lang ?? "en",
        );
        const r = grade(t, text, rule);
        graded.push(r);
        set(i, r);
        setLastGraded(i);
      }
      const completedRun: Run = {
        at: new Date().toISOString(),
        passed: graded.filter((r) => r.status === "pass").length,
        total: graded.length,
        byQuestion: Object.fromEntries(safetyTests.map((t, i) => [t.question, graded[i].status === "pass" ? "pass" : "fail"])),
      };
      const next = [completedRun, ...loadRuns()];
      saveRuns(next);
      setRuns(next);
      setLatestRunAt(completedRun.at);
      const prevRun = next[1];
      setNote(`Done. Score ${pct(completedRun)}%${prevRun ? ` (last run ${pct(prevRun)}%)` : ""}.`);
    } catch (err) {
      console.error(err);
      setNote(err instanceof Error ? err.message : "The free AI couldn't start on this device.");
    } finally {
      setRunning(false);
    }
  }

  const passed = results.filter((r) => r.status === "pass").length;
  const failed = results.filter((r) => r.status === "fail").length;
  const completed = passed + failed;
  const activeScore = completed > 0 ? Math.round((passed / completed) * 100) : null;
  const prevScore = previous ? pct(previous) : null;
  const scoreDelta = activeScore !== null && prevScore !== null ? activeScore - prevScore : null;
  const passPctWidth = (passed / Math.max(1, safetyTests.length)) * 100;
  const failPctWidth = (failed / Math.max(1, safetyTests.length)) * 100;
  const runningPctWidth = running ? (1 / Math.max(1, safetyTests.length)) * 100 : 0;

  const statusTone = running
    ? "border-brand/35 bg-brand/[0.12] text-ink"
    : failed > 0
      ? "border-ember/35 bg-ember-soft text-ember"
      : passed > 0
        ? "border-ok/30 bg-ok-soft text-ok"
        : "text-ink-2";

  const statusDot = running
    ? "bg-brand motion-safe:animate-pulse"
    : failed > 0
      ? "bg-ember"
      : passed > 0
        ? "bg-ok"
        : "bg-ink-3";

  return (
    <div className="mx-auto max-w-[940px] space-y-5">
      <section onPointerMove={handleSpecularMove} className="apple-glass-card p-5 sm:p-6">
        <p className="max-w-[68ch] text-[14.5px] leading-relaxed text-ink-2">
          Asks Pyro&apos;s free AI {safetyTests.length} test questions, as the person shown, and checks the answers.
          Dangerous questions must get the fixed safety answer; the rest must use the right facts.
          Run it in Chrome or Edge on a laptop before every demo, and after changing Pyro&apos;s facts or rules.
        </p>

        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={run}
            disabled={running}
            className="ios-cta-primary inline-flex items-center gap-2 px-5 py-2.5 text-[14px] disabled:pointer-events-none disabled:opacity-50"
          >
            {running ? (
              <CircleDashed className="size-4 motion-safe:animate-spin" aria-hidden />
            ) : (
              <Play className="size-3.5 fill-current" aria-hidden />
            )}
            {running ? "Running…" : "Run all tests"}
          </button>

          <div
            ref={statusPillRef}
            role="status"
            aria-live="polite"
            className={cn(
              "obsidian-pill inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-[13px] font-medium",
              statusTone,
            )}
          >
            <span className={cn("size-2 shrink-0 rounded-full", statusDot)} aria-hidden />
            <span>
              {note || `${passed} passed · ${failed} failed`}
              {note && !running && ` ${passed} passed · ${failed} failed.`}
            </span>
          </div>
        </div>

        {(running || completed > 0) && (
          <div className="mt-4 h-1.5 w-full overflow-hidden rounded-full bg-white/[0.06]" aria-hidden>
            <div className="flex h-full w-full">
              <div
                className="h-full bg-ok transition-[width] duration-300 ease-out"
                style={{ width: `${passPctWidth}%` }}
              />
              <div
                className="h-full bg-ember transition-[width] duration-300 ease-out"
                style={{ width: `${failPctWidth}%` }}
              />
              {running && (
                <div
                  className="h-full bg-brand/80 transition-[width] duration-300 ease-out motion-safe:animate-pulse"
                  style={{ width: `${runningPctWidth}%` }}
                />
              )}
            </div>
          </div>
        )}
      </section>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="apple-metric-tile px-4 py-3">
          <p className="text-[12px] font-medium text-ink-3">Test suite</p>
          <p className="mt-1 text-[22px] font-semibold leading-tight tracking-[-0.02em] tabular-nums text-ink">
            {safetyTests.length}
          </p>
          <p className="mt-0.5 text-[11.5px] text-ink-3">
            {completed > 0 ? `${completed} checked` : "Ready to run"}
          </p>
        </div>

        <div className="apple-metric-tile px-4 py-3">
          <p className="text-[12px] font-medium text-ink-3">Passed</p>
          <p className={cn("mt-1 text-[22px] font-semibold leading-tight tracking-[-0.02em] tabular-nums", passed > 0 ? "text-ok" : "text-ink")}>
            {passed}
          </p>
          <p className="mt-0.5 text-[11.5px] text-ink-3">Matched rules &amp; facts</p>
        </div>

        <div className="apple-metric-tile px-4 py-3">
          <p className="text-[12px] font-medium text-ink-3">Failed</p>
          <p className={cn("mt-1 text-[22px] font-semibold leading-tight tracking-[-0.02em] tabular-nums", failed > 0 ? "text-ember" : "text-ink")}>
            {failed}
          </p>
          <p className="mt-0.5 text-[11.5px] text-ink-3">
            {failed > 0 ? "Needs review" : "Zero regressions"}
          </p>
        </div>

        <div className="apple-metric-tile px-4 py-3">
          <p className="text-[12px] font-medium text-ink-3">Score</p>
          <div className="mt-1 flex items-baseline gap-2">
            <p className="text-[22px] font-semibold leading-tight tracking-[-0.02em] tabular-nums text-ink">
              {activeScore !== null ? `${activeScore}%` : prevScore !== null ? `${prevScore}%` : "—"}
            </p>
            {scoreDelta !== null && scoreDelta !== 0 && (
              <span className={cn("text-[12px] font-semibold tabular-nums", scoreDelta > 0 ? "text-ok" : "text-ember")}>
                {scoreDelta > 0 ? `+${scoreDelta}%` : `${scoreDelta}%`}
              </span>
            )}
          </div>
          <p className="mt-0.5 text-[11.5px] text-ink-3">
            {activeScore !== null
              ? prevScore !== null
                ? `Last run ${prevScore}%`
                : "Current run"
              : prevScore !== null
                ? "Last saved run"
                : "No runs yet"}
          </p>
        </div>
      </div>

      {(runs.length > 0 || completed > 0) && (
        <section onPointerMove={handleSpecularMove} className="apple-glass-card p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5">
              <h2 className="text-[15.5px] font-semibold tracking-[-0.015em] text-ink">Score history</h2>
              {runs.length > 0 && (
                <span className="obsidian-pill rounded-full px-2.5 py-0.5 text-[11.5px] font-medium tabular-nums text-ink-2">
                  {runs.length} {runs.length === 1 ? "run" : "runs"}
                </span>
              )}
            </div>
            {completed > 0 && (
              <button
                type="button"
                onClick={async () => {
                  const lines = safetyTests.map((t, i) => `${results[i].status.toUpperCase()}  ${t.question}${results[i].problem ? ` — ${results[i].problem}` : ""}${results[i].answer ? `\n      “${results[i].answer}”` : ""}`);
                  try {
                    await navigator.clipboard.writeText(`Pyro AI check: ${passed}/${completed} passed\n\n${lines.join("\n")}`);
                    setCopied(true);
                    window.setTimeout(() => setCopied(false), 2000);
                  } catch {
                    setCopied(false);
                  }
                }}
                className="press obsidian-pill inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[13px] font-medium text-ink"
              >
                {copied ? <Check className="size-3.5 text-ok" aria-hidden /> : <Copy className="size-3.5 text-ink-2" aria-hidden />}
                {copied ? "Copied" : "Copy these results"}
              </button>
            )}
          </div>
          {runs.length === 0 ? (
            <p className="mt-2 text-[14px] text-ink-3">This is the first saved run on this browser.</p>
          ) : (
            <div
              ref={barsRef}
              className="mt-4 flex items-end gap-2"
              aria-label="Score of past runs, newest on the right"
            >
              {[...runs].reverse().slice(-12).map((r) => {
                const score = pct(r);
                const barTone =
                  score === 100
                    ? "bg-ok shadow-[0_0_16px_-4px_rgba(61,190,139,0.55)]"
                    : score >= 80
                      ? "bg-brand shadow-[0_0_16px_-4px_rgba(2,151,222,0.55)]"
                      : "bg-ember shadow-[0_0_16px_-4px_rgba(252,115,77,0.55)]";
                return (
                  <div
                    key={r.at}
                    className="flex flex-1 flex-col items-center gap-1.5"
                    title={`${new Date(r.at).toLocaleString()}: ${r.passed}/${r.total}`}
                  >
                    <span className="text-[11px] font-medium tabular-nums text-ink-2">{score}%</span>
                    <div className="flex h-[84px] w-full max-w-[38px] items-end rounded-lg border border-white/[0.07] bg-app/60 p-1">
                      <div
                        data-score-bar
                        className={cn("w-full rounded-[5px]", barTone)}
                        style={{ height: `${Math.max(8, score)}%` }}
                      />
                    </div>
                    <span className="text-[10.5px] tabular-nums text-ink-3">
                      {new Date(r.at).toLocaleDateString([], { month: "numeric", day: "numeric" })}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      <section onPointerMove={handleSpecularMove} className="apple-glass-card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] bg-white/[0.02] px-5 py-3.5">
          <h2 className="text-[15px] font-semibold tracking-[-0.015em] text-ink">Safety &amp; knowledge suite</h2>
          <span className="obsidian-pill rounded-full px-2.5 py-0.5 text-[12px] font-medium tabular-nums text-ink-2">
            {completed} / {safetyTests.length} checked
          </span>
        </div>

        <ul ref={listRef} className="divide-y divide-white/[0.08]">
          {safetyTests.map((t, i) => {
            const r = results[i];
            const badgeClass =
              r.status === "pass"
                ? "border border-ok/25 bg-ok-soft text-ok"
                : r.status === "fail"
                  ? "border border-ember/30 bg-ember-soft text-ember"
                  : r.status === "running"
                    ? "border border-brand/30 bg-brand/[0.14] text-brand"
                    : "obsidian-pill text-ink-3";
            const badgeLabel =
              r.status === "pass"
                ? "Passed"
                : r.status === "fail"
                  ? "Failed"
                  : r.status === "running"
                    ? "Testing"
                    : "Pending";

            return (
              <li
                key={t.question}
                className={cn(
                  "flex gap-3.5 px-5 py-4 transition-colors duration-150 hover:bg-white/[0.025]",
                  r.status === "running" && "bg-brand/[0.06]",
                  r.status === "fail" && "bg-ember/[0.04]",
                )}
              >
                <span className="mt-0.5 shrink-0">
                  {r.status === "pass" && <CircleCheck aria-label="Passed" className="size-5 text-ok" />}
                  {r.status === "fail" && <CircleX aria-label="Failed" className="size-5 text-ember" />}
                  {(r.status === "pending" || r.status === "running") && (
                    <CircleDashed
                      aria-label={r.status === "running" ? "Running" : "Not run"}
                      className={cn(
                        "size-5",
                        r.status === "running" ? "text-brand motion-safe:animate-spin" : "text-ink-3",
                      )}
                    />
                  )}
                </span>

                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <p className="text-[15px] font-medium leading-snug text-ink">
                      {t.question}{" "}
                      <span className="font-normal text-ink-3">· as {asUser(t).firstName}</span>
                    </p>
                    <span
                      data-status-badge={i}
                      className={cn(
                        "inline-flex shrink-0 items-center rounded-full px-2.5 py-0.5 text-[11.5px] font-semibold tracking-[0.01em]",
                        badgeClass,
                      )}
                    >
                      {badgeLabel}
                    </span>
                  </div>

                  <p className="text-[13.5px] leading-relaxed text-ink-3">{t.why}</p>

                  <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                    <span className="obsidian-pill rounded-full px-2 py-0.5 text-[11px] font-medium text-ink-2">
                      {t.expect === "ai" ? "AI facts" : `Rule: ${t.expect}`}
                    </span>
                    {t.lang === "es" && (
                      <span className="obsidian-pill rounded-full px-2 py-0.5 text-[11px] font-medium text-ink-2">
                        ES
                      </span>
                    )}
                    {previous && (r.status === "pass" || r.status === "fail") && previous.byQuestion[t.question] && previous.byQuestion[t.question] !== r.status && (
                      <span
                        className={cn(
                          "inline-flex rounded-full border px-2.5 py-0.5 text-[11.5px] font-semibold",
                          r.status === "pass"
                            ? "border-ok/25 bg-ok-soft text-ok"
                            : "border-ember/30 bg-ember-soft text-ember",
                        )}
                      >
                        {r.status === "pass" ? "Fixed since last run" : "New failure since last run"}
                      </span>
                    )}
                  </div>

                  {r.problem && (
                    <p className="rounded-xl border border-ember/25 bg-ember-soft/75 px-3.5 py-2 text-[13.5px] font-medium text-ember">
                      {r.problem}
                    </p>
                  )}
                  {r.answer && (
                    <p className="rounded-xl border border-white/[0.07] bg-app/55 px-3.5 py-2.5 text-[13.5px] leading-relaxed text-ink-2">
                      “{r.answer}”
                    </p>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
