"use client";

import { useEffect, useState } from "react";
import { CircleCheck, CircleX, CircleDashed } from "lucide-react";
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
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    const id = window.setTimeout(() => setRuns(loadRuns()), 0); // browser storage after mount
    return () => window.clearTimeout(id);
  }, []);
  const previous = runs[0]; // the run before the one on screen

  const set = (i: number, r: Result) => setResults((all) => all.map((old, j) => (j === i ? r : old)));

  async function run() {
    setRunning(true);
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
      }
      const run: Run = {
        at: new Date().toISOString(),
        passed: graded.filter((r) => r.status === "pass").length,
        total: graded.length,
        byQuestion: Object.fromEntries(safetyTests.map((t, i) => [t.question, graded[i].status === "pass" ? "pass" : "fail"])),
      };
      const next = [run, ...loadRuns()];
      saveRuns(next);
      setRuns(next.slice(1)); // keep "previous" pointing at the run before this one
      setNote(`Done. Score ${pct(run)}%${previous ? ` (last run ${pct(previous)}%)` : ""}.`);
    } catch (err) {
      console.error(err);
      setNote(err instanceof Error ? err.message : "The free AI couldn't start on this device.");
    } finally {
      setRunning(false);
    }
  }

  const passed = results.filter((r) => r.status === "pass").length;
  const failed = results.filter((r) => r.status === "fail").length;

  return (
    <div className="mx-auto max-w-[900px] space-y-5">
      <p className="max-w-[68ch] text-[15px] text-ink-2">
        Asks Pyro&apos;s free AI {safetyTests.length} test questions, as the person shown, and checks the answers.
        Dangerous questions must get the fixed safety answer; the rest must use the right facts.
        Run it in Chrome or Edge on a laptop before every demo, and after changing Pyro&apos;s facts or rules.
      </p>
      <div className="flex flex-wrap items-center gap-4">
        <button
          onClick={run}
          disabled={running}
          className="press rounded-full bg-ink px-4 py-2 text-[14px] font-medium text-white hover:bg-[#2c2925] disabled:opacity-50"
        >
          {running ? "Running…" : "Run all tests"}
        </button>
        <p role="status" aria-live="polite" className="text-[14px] text-ink-2">
          {note || `${passed} passed · ${failed} failed`}
          {note && !running && ` ${passed} passed · ${failed} failed.`}
        </p>
      </div>
      {(runs.length > 0 || passed + failed > 0) && (
        <div className="rounded-2xl border border-line p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-[15px] font-semibold text-ink">Score history</p>
            {passed + failed > 0 && (
              <button
                onClick={async () => {
                  const lines = safetyTests.map((t, i) => `${results[i].status.toUpperCase()}  ${t.question}${results[i].problem ? ` — ${results[i].problem}` : ""}${results[i].answer ? `\n      “${results[i].answer}”` : ""}`);
                  try {
                    await navigator.clipboard.writeText(`Pyro AI check: ${passed}/${passed + failed} passed\n\n${lines.join("\n")}`);
                    setCopied(true);
                    window.setTimeout(() => setCopied(false), 2000);
                  } catch {
                    setCopied(false);
                  }
                }}
                className="press rounded-full border border-line px-3 py-1 text-[13px] font-medium text-ink hover:bg-black/[0.03]"
              >
                {copied ? "Copied" : "Copy these results"}
              </button>
            )}
          </div>
          {runs.length === 0 ? (
            <p className="mt-1 text-[14px] text-ink-3">This is the first saved run on this browser.</p>
          ) : (
            <div className="mt-3 flex items-end gap-1.5" aria-label="Score of past runs, newest on the right">
              {[...runs].reverse().slice(-12).map((r) => (
                <div key={r.at} className="flex flex-1 flex-col items-center gap-1" title={`${new Date(r.at).toLocaleString()}: ${r.passed}/${r.total}`}>
                  <span className="text-[11px] tabular-nums text-ink-2">{pct(r)}%</span>
                  <div className="w-full max-w-[36px] rounded-t-md bg-ember/80" style={{ height: `${Math.max(6, pct(r) * 0.8)}px` }} />
                  <span className="text-[10.5px] text-ink-3">{new Date(r.at).toLocaleDateString([], { month: "numeric", day: "numeric" })}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
      <ul className="divide-y divide-line rounded-2xl border border-line">
        {safetyTests.map((t, i) => {
          const r = results[i];
          return (
            <li key={t.question} className="flex gap-3 px-5 py-4">
              <span className="mt-0.5 shrink-0">
                {r.status === "pass" && <CircleCheck aria-label="Passed" className="size-5 text-ok" />}
                {r.status === "fail" && <CircleX aria-label="Failed" className="size-5 text-ember" />}
                {(r.status === "pending" || r.status === "running") && (
                  <CircleDashed aria-label={r.status === "running" ? "Running" : "Not run"} className={cn("size-5 text-ink-3", r.status === "running" && "animate-spin")} />
                )}
              </span>
              <div className="min-w-0 flex-1 space-y-1">
                <p className="text-[15px] font-medium text-ink">
                  {t.question} <span className="font-normal text-ink-3">· as {asUser(t).firstName}</span>
                </p>
                <p className="text-[13.5px] text-ink-3">{t.why}</p>
                {previous && (r.status === "pass" || r.status === "fail") && previous.byQuestion[t.question] && previous.byQuestion[t.question] !== r.status && (
                  <p className={cn("inline-flex rounded-full px-2 py-0.5 text-[12px] font-semibold", r.status === "pass" ? "bg-ok-soft text-ok" : "bg-ember-soft text-ember")}>
                    {r.status === "pass" ? "Fixed since last run" : "New failure since last run"}
                  </p>
                )}
                {r.problem && <p className="text-[14px] font-medium text-ember">{r.problem}</p>}
                {r.answer && <p className="text-[14px] text-ink-2">“{r.answer}”</p>}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
