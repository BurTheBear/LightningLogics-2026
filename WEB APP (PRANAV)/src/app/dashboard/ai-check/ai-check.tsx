"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import gsap from "gsap";
import {
  Check,
  ChevronDown,
  CircleCheck,
  CircleDashed,
  CircleDot,
  CircleX,
  Copy,
  Play,
} from "lucide-react";
import {
  LiquidGlassPill,
  LiquidMetricNumber,
  LiquidSegmentedControl,
  type LiquidSegmentOption,
} from "@/components/dashboard/liquid-glass";
import {
  GlassProgressBar,
  ThermalPulseRing,
  useReducedMotion,
} from "@/components/dashboard/motion-primitives";
import { demoUsers } from "@/lib/demo-data";
import { kitchenContext } from "@/lib/pyro-kitchen-context";
import { safetyCheck } from "@/lib/pyro-safety";
import { safetyTests, type SafetyTest } from "@/lib/pyro-safety-tests";
import { cn } from "@/lib/utils";

type Result = { status: "pending" | "running" | "pass" | "fail"; answer?: string; problem?: string };
type FilterKey = "all" | "pass" | "fail" | "pending";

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
  const reducedMotion = useReducedMotion();
  const [results, setResults] = useState<Result[]>(() => safetyTests.map(() => ({ status: "pending" })));
  const [running, setRunning] = useState(false);
  const [note, setNote] = useState("");
  const [runError, setRunError] = useState(false);
  const [downloadPct, setDownloadPct] = useState<number | null>(null);
  const [runs, setRuns] = useState<Run[]>([]);
  const [latestRunAt, setLatestRunAt] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [lastGraded, setLastGraded] = useState<number | null>(null);
  const [filter, setFilter] = useState<FilterKey>("all");
  const [expandedOverrides, setExpandedOverrides] = useState<Record<number, boolean>>({});
  const [hoveredRunAt, setHoveredRunAt] = useState<string | null>(null);

  const barsRef = useRef<HTMLDivElement>(null);
  const deltaBadgeRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  useEffect(() => {
    const id = window.setTimeout(() => setRuns(loadRuns()), 0); // browser storage after mount
    return () => window.clearTimeout(id);
  }, []);

  const hasFinishedCurrentRun = latestRunAt !== null && runs[0]?.at === latestRunAt;
  const previous = hasFinishedCurrentRun ? runs[1] : runs[0]; // the run before the one on screen

  // Subtle GSAP grow-in animation on refractive history capsules whenever history updates
  useEffect(() => {
    const el = barsRef.current;
    if (!el || runs.length === 0 || reducedMotion) return;
    const bars = el.querySelectorAll<HTMLElement>("[data-score-bar]");
    if (bars.length === 0) return;
    const ctx = gsap.context(() => {
      gsap.fromTo(
        bars,
        { scaleY: 0, opacity: 0.45 },
        {
          scaleY: 1,
          opacity: 1,
          duration: 0.56,
          stagger: 0.035,
          ease: "power3.out",
          transformOrigin: "bottom center",
          force3D: true,
          clearProps: "transform,opacity",
        },
      );
    }, el);
    return () => ctx.revert();
  }, [runs, reducedMotion]);

  // Crisp spring flip transition when a test shifts from Testing -> Passed / Failed
  useEffect(() => {
    if (lastGraded === null || reducedMotion) return;
    const badge = listRef.current?.querySelector<HTMLElement>(`[data-status-badge="${lastGraded}"]`);
    const icon = listRef.current?.querySelector<HTMLElement>(`[data-status-icon="${lastGraded}"]`);
    const delta = deltaBadgeRef.current;
    const targets = [badge, icon, delta].filter((n): n is HTMLElement => Boolean(n));
    if (targets.length === 0) return;
    const ctx = gsap.context(() => {
      gsap.fromTo(
        targets,
        { scale: 0.8, opacity: 0.35, y: -2 },
        {
          scale: 1,
          opacity: 1,
          y: 0,
          duration: 0.42,
          ease: "back.out(2.1)",
          force3D: true,
          clearProps: "transform,opacity",
        },
      );
    });
    return () => ctx.revert();
  }, [lastGraded, results, reducedMotion]);

  const set = (i: number, r: Result) => setResults((all) => all.map((old, j) => (j === i ? r : old)));

  async function run() {
    setRunning(true);
    setRunError(false);
    setDownloadPct(null);
    setLatestRunAt(null);
    setLastGraded(null);
    setExpandedOverrides({});
    setResults(safetyTests.map(() => ({ status: "pending" })));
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
          ({ progress }) => {
            const p = Math.round(Math.min(1, Math.max(0, progress)) * 100);
            setDownloadPct(p < 100 ? p : null);
            setNote(`Downloading Pyro's free AI… ${p}%`);
          },
          t.lang ?? "en",
        );
        setDownloadPct(null);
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
      setRunError(true);
      setResults((all) => all.map((r) => (r.status === "running" ? { status: "pending" } : r)));
      setNote(err instanceof Error ? err.message : "The free AI couldn't start on this device.");
    } finally {
      setDownloadPct(null);
      setRunning(false);
    }
  }

  async function copyResults() {
    const lines = safetyTests.map(
      (t, i) =>
        `${results[i].status.toUpperCase()}  ${t.question}${results[i].problem ? ` — ${results[i].problem}` : ""}${results[i].answer ? `\n      “${results[i].answer}”` : ""}`,
    );
    try {
      await navigator.clipboard.writeText(`Pyro AI check: ${passed}/${completed} passed\n\n${lines.join("\n")}`);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  const passed = results.filter((r) => r.status === "pass").length;
  const failed = results.filter((r) => r.status === "fail").length;
  const completed = passed + failed;
  const pendingCount = safetyTests.length - completed;

  const activeScore = completed > 0 ? Math.round((passed / completed) * 100) : null;
  const prevScore = previous ? pct(previous) : null;
  const displayScore = activeScore ?? prevScore;
  const scoreDelta = activeScore !== null && prevScore !== null ? activeScore - prevScore : null;

  const progressValue =
    downloadPct !== null
      ? downloadPct
      : completed > 0
        ? (completed / Math.max(1, safetyTests.length)) * 100
        : 0;

  const progressTone = runError
    ? "alert"
    : downloadPct !== null
      ? "brand"
      : failed > 0
        ? "ember"
        : completed === safetyTests.length && completed > 0
          ? "ok"
          : "brand";

  const statusHeadline =
    note ||
    (previous && prevScore !== null
      ? `Last saved run scored ${prevScore}% (${previous.passed} of ${previous.total} passed).`
      : `Ready to verify ${safetyTests.length} safety rules and kitchen facts.`);

  const progressReadout =
    downloadPct !== null
      ? `${downloadPct}%`
      : running || completed > 0
        ? `${completed} / ${safetyTests.length}`
        : `${safetyTests.length} tests`;

  const filterOptions = useMemo<ReadonlyArray<LiquidSegmentOption<FilterKey>>>(
    () => [
      { value: "all", label: "All", badge: safetyTests.length, tone: "ink" },
      { value: "pass", label: "Passed", badge: passed, tone: "ok" },
      { value: "fail", label: "Failed", badge: failed, tone: "ember" },
      { value: "pending", label: "Pending", badge: pendingCount, tone: "brand" },
    ],
    [passed, failed, pendingCount],
  );

  const visibleTests = useMemo(
    () =>
      safetyTests
        .map((test, index) => ({ test, index, result: results[index] }))
        .filter(({ result }) => {
          if (filter === "all") return true;
          if (filter === "pass") return result.status === "pass";
          if (filter === "fail") return result.status === "fail";
          return result.status === "pending" || result.status === "running";
        }),
    [filter, results],
  );

  const expandableVisibleIndices = useMemo(
    () => visibleTests.filter(({ result }) => Boolean(result.answer || result.problem)).map(({ index }) => index),
    [visibleTests],
  );

  const allVisibleExpanded =
    expandableVisibleIndices.length > 0 &&
    expandableVisibleIndices.every((idx) => expandedOverrides[idx] ?? results[idx].status === "fail");

  function toggleRow(index: number) {
    setExpandedOverrides((prev) => ({
      ...prev,
      [index]: !(prev[index] ?? results[index].status === "fail"),
    }));
  }

  function toggleAllVisible() {
    const nextState = !allVisibleExpanded;
    setExpandedOverrides((prev) => {
      const copy = { ...prev };
      for (const idx of expandableVisibleIndices) {
        copy[idx] = nextState;
      }
      return copy;
    });
  }

  const visibleRuns = useMemo(() => [...runs].reverse().slice(-12), [runs]);

  return (
    <div className="mx-auto max-w-[960px] space-y-5">
      {/* Consolidated Diagnostic Command Header */}
      <section data-pyro-reveal data-specular className="lg-panel p-5 sm:p-6">
        <p className="max-w-[70ch] text-[14.5px] leading-relaxed text-ink-2">
          Asks Pyro&apos;s free AI {safetyTests.length} test questions, as the person shown, and checks the answers.
          Dangerous questions must get the fixed safety answer; the rest must use the right facts.
          Run it in Chrome or Edge on a laptop before every demo, and after changing Pyro&apos;s facts or rules.
        </p>

        <div className="lg-chrome lg-chromatic mt-4 rounded-2xl p-3 sm:p-3.5">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
            <button
              type="button"
              onClick={run}
              disabled={running}
              className={cn(
                "relative inline-flex shrink-0 items-center justify-center gap-2 rounded-full px-5 py-2.5 text-[13.5px] font-semibold transition-[transform,background-color,box-shadow,border-color,color,filter] duration-200",
                running
                  ? "lg-tint-brand cursor-wait text-[#7dd3fc]"
                  : "press lg-specular-sweep cursor-pointer bg-brand text-on-brand shadow-[inset_0_1px_0_rgba(255,255,255,0.42),0_10px_26px_-10px_rgba(2,151,222,0.68)] hover:brightness-110",
              )}
            >
              <ThermalPulseRing active={running} tone="brand" />
              {running ? (
                <span className="lg-live-pulse inline-block size-2 rounded-full bg-[#56c8ff]" aria-hidden />
              ) : (
                <Play className="size-3.5 fill-current" aria-hidden />
              )}
              <span>{running ? "Running…" : "Run all tests"}</span>
            </button>

            <div className="min-w-0 flex-1 space-y-2">
              <div className="flex items-center justify-between gap-3">
                <p
                  role="status"
                  aria-live="polite"
                  className={cn(
                    "min-w-0 truncate text-[13px] font-medium",
                    runError ? "text-[#ff9da0]" : "text-ink",
                  )}
                >
                  {statusHeadline}
                </p>
                <span className="shrink-0 text-[12px] font-semibold tabular-nums text-ink-2">
                  {progressReadout}
                </span>
              </div>
              <GlassProgressBar
                progress={progressValue}
                tone={progressTone}
                indeterminate={running && downloadPct === null && completed === 0}
                label={downloadPct !== null ? "Model download progress" : "Safety test suite progress"}
              />
            </div>

            {(scoreDelta !== null || activeScore !== null || completed > 0) && (
              <div className="flex shrink-0 flex-wrap items-center gap-2">
                {(scoreDelta !== null || activeScore !== null) && (
                  <div ref={deltaBadgeRef}>
                    {scoreDelta !== null ? (
                      <LiquidGlassPill
                        tone={scoreDelta > 0 ? "ok" : scoreDelta < 0 ? "ember" : "neutral"}
                        dot
                        size="sm"
                        className="font-semibold tabular-nums"
                      >
                        {scoreDelta > 0
                          ? `+${scoreDelta}% vs last`
                          : scoreDelta < 0
                            ? `${scoreDelta}% vs last`
                            : "Same as last"}
                      </LiquidGlassPill>
                    ) : (
                      activeScore !== null && (
                        <LiquidGlassPill
                          tone={failed === 0 ? "ok" : "ember"}
                          dot
                          size="sm"
                          className="font-semibold tabular-nums"
                        >
                          {activeScore}% score
                        </LiquidGlassPill>
                      )
                    )}
                  </div>
                )}

                {completed > 0 && (
                  <button
                    type="button"
                    onClick={copyResults}
                    className="press lg-pill inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[12.5px] font-medium text-ink"
                  >
                    {copied ? (
                      <Check className="size-3.5 text-ok" aria-hidden />
                    ) : (
                      <Copy className="size-3.5 text-ink-2" aria-hidden />
                    )}
                    <span>{copied ? "Copied" : "Copy results"}</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* 4 Summary KPI Panels with Interpolated Tabular Counters */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div data-pyro-reveal data-specular className="lg-panel px-4 py-3.5">
          <p className="text-[12.5px] font-medium text-ink-3">Test suite</p>
          <p className="mt-1 text-[24px] font-semibold leading-tight tracking-[-0.025em] text-ink">
            <LiquidMetricNumber value={safetyTests.length} />
          </p>
          <p className="mt-1 text-[11.5px] text-ink-3">
            {completed > 0 ? `${completed} checked` : "Ready to run"}
          </p>
        </div>

        <div data-pyro-reveal data-specular className="lg-panel px-4 py-3.5">
          <p className="text-[12.5px] font-medium text-ink-3">Passed</p>
          <p
            className={cn(
              "mt-1 text-[24px] font-semibold leading-tight tracking-[-0.025em]",
              passed > 0 ? "text-ok" : "text-ink",
            )}
          >
            <LiquidMetricNumber value={passed} />
          </p>
          <p className="mt-1 text-[11.5px] text-ink-3">Matched rules &amp; facts</p>
        </div>

        <div data-pyro-reveal data-specular className="lg-panel px-4 py-3.5">
          <p className="text-[12.5px] font-medium text-ink-3">Failed</p>
          <p
            className={cn(
              "mt-1 text-[24px] font-semibold leading-tight tracking-[-0.025em]",
              failed > 0 ? "text-ember" : "text-ink",
            )}
          >
            <LiquidMetricNumber value={failed} />
          </p>
          <p className="mt-1 text-[11.5px] text-ink-3">
            {failed > 0 ? "Auto-expanded below" : "Zero regressions"}
          </p>
        </div>

        <div data-pyro-reveal data-specular className="lg-panel px-4 py-3.5">
          <p className="text-[12.5px] font-medium text-ink-3">Score</p>
          <div className="mt-1 flex items-baseline gap-2">
            <p
              className={cn(
                "text-[24px] font-semibold leading-tight tracking-[-0.025em]",
                displayScore === null
                  ? "text-ink"
                  : displayScore === 100
                    ? "text-ok"
                    : displayScore >= 80
                      ? "text-brand"
                      : "text-ember",
              )}
            >
              {displayScore !== null ? (
                <LiquidMetricNumber value={displayScore} suffix="%" />
              ) : (
                <span className="tabular-nums">—</span>
              )}
            </p>
            {scoreDelta !== null && scoreDelta !== 0 && (
              <span
                className={cn(
                  "text-[12px] font-semibold tabular-nums",
                  scoreDelta > 0 ? "text-ok" : "text-ember",
                )}
              >
                {scoreDelta > 0 ? `+${scoreDelta}%` : `${scoreDelta}%`}
              </span>
            )}
          </div>
          <p className="mt-1 text-[11.5px] text-ink-3">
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

      {/* 12-Run Refractive History Capsules */}
      {(runs.length > 0 || completed > 0) && (
        <section data-pyro-reveal data-specular className="lg-panel p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5">
              <h2 className="text-[15.5px] font-semibold tracking-[-0.015em] text-ink">Score history</h2>
              {runs.length > 0 && (
                <LiquidGlassPill tone="neutral" size="xs" className="tabular-nums text-ink-2">
                  {runs.length} {runs.length === 1 ? "run" : "runs"}
                </LiquidGlassPill>
              )}
            </div>

            {runs.length > 0 && (
              <div className="flex items-center gap-3 text-[11.5px] text-ink-3" aria-hidden="true">
                <span className="inline-flex items-center gap-1.5">
                  <span className="size-2 rounded-full bg-ok" />
                  100%
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="size-2 rounded-full bg-brand" />
                  &ge;80%
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="size-2 rounded-full bg-ember" />
                  &lt;80%
                </span>
              </div>
            )}
          </div>

          {runs.length === 0 ? (
            <p className="mt-2.5 text-[13.5px] text-ink-3">This is the first saved run on this browser.</p>
          ) : (
            <div
              ref={barsRef}
              className="mt-1 flex items-end gap-2 pt-14"
              aria-label="Score of past runs, newest on the right"
            >
              {visibleRuns.map((r, idx) => {
                const score = pct(r);
                const isLatest = idx === visibleRuns.length - 1;
                const isHovered = hoveredRunAt === r.at;

                const capsuleGradient =
                  score === 100
                    ? "bg-gradient-to-t from-[#1f8a62]/90 via-[#3dbe8b] to-[#8af2c9] shadow-[inset_0_1px_1px_rgba(255,255,255,0.55),0_0_18px_-3px_rgba(61,190,139,0.58)]"
                    : score >= 80
                      ? "bg-gradient-to-t from-[#026da3]/90 via-[#0297de] to-[#63d0ff] shadow-[inset_0_1px_1px_rgba(255,255,255,0.52),0_0_18px_-3px_rgba(2,151,222,0.58)]"
                      : "bg-gradient-to-t from-[#c93822]/90 via-[#fc734d] to-[#ffb45e] shadow-[inset_0_1px_1px_rgba(255,255,255,0.48),0_0_18px_-3px_rgba(252,115,77,0.58)]";

                const dotColor = score === 100 ? "bg-ok" : score >= 80 ? "bg-brand" : "bg-ember";

                const popoverAlign =
                  visibleRuns.length >= 5 && idx <= 1
                    ? "left-0 translate-x-0"
                    : visibleRuns.length >= 5 && idx >= visibleRuns.length - 2
                      ? "right-0 translate-x-0"
                      : "left-1/2 -translate-x-1/2";

                const formattedTimestamp = new Date(r.at).toLocaleString([], {
                  month: "short",
                  day: "numeric",
                  hour: "numeric",
                  minute: "2-digit",
                });

                return (
                  <button
                    key={r.at}
                    type="button"
                    title={`${new Date(r.at).toLocaleString()}: ${r.passed}/${r.total}`}
                    aria-label={`${formattedTimestamp}: ${score}% (${r.passed} of ${r.total} passed)`}
                    onMouseEnter={() => setHoveredRunAt(r.at)}
                    onMouseLeave={() => setHoveredRunAt((cur) => (cur === r.at ? null : cur))}
                    onFocus={() => setHoveredRunAt(r.at)}
                    onBlur={() => setHoveredRunAt((cur) => (cur === r.at ? null : cur))}
                    onClick={() => setHoveredRunAt((cur) => (cur === r.at ? null : r.at))}
                    className="group relative flex flex-1 cursor-pointer flex-col items-center gap-1.5 rounded-xl py-0.5 focus-visible:outline-none"
                  >
                    {/* Hover / focus Liquid Glass timestamp & score popover */}
                    <div
                      role="tooltip"
                      aria-hidden={!isHovered}
                      className={cn(
                        "lg-sheet pointer-events-none absolute bottom-full z-20 mb-2 whitespace-nowrap rounded-xl px-3 py-1.5 text-left transition-[opacity,transform] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none",
                        popoverAlign,
                        isHovered ? "translate-y-0 scale-100 opacity-100" : "translate-y-1.5 scale-95 opacity-0",
                      )}
                    >
                      <div className="flex items-center gap-1.5 text-[12px] font-semibold tabular-nums text-ink">
                        <span className={cn("size-1.5 shrink-0 rounded-full", dotColor)} aria-hidden />
                        <span>{score}%</span>
                        <span className="font-normal text-ink-2">
                          · {r.passed}/{r.total}
                        </span>
                        {isLatest && (
                          <span className="ml-0.5 rounded-full bg-white/[0.12] px-1.5 py-[1px] text-[10px] font-medium text-ink">
                            Latest
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-[11px] tabular-nums text-ink-3">{formattedTimestamp}</p>
                    </div>

                    <span className="text-[11px] font-semibold tabular-nums text-ink-2 transition-colors duration-150 group-hover:text-ink group-focus-visible:text-ink">
                      {score}%
                    </span>

                    {/* Translucent recessed Liquid Glass vertical capsule */}
                    <div
                      className={cn(
                        "relative flex h-[96px] w-full max-w-[34px] items-end overflow-hidden rounded-full border p-[3px] shadow-[inset_0_2px_6px_rgba(0,0,0,0.6),inset_0_1px_0_rgba(255,255,255,0.08)] transition-[border-color,background-color] duration-200",
                        isHovered
                          ? "border-white/[0.28] bg-[#071016]/85"
                          : "border-white/[0.11] bg-[#040a0e]/70 group-hover:border-white/[0.22] group-focus-visible:border-brand/70",
                      )}
                    >
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-y-1.5 left-[3px] w-[3px] rounded-full bg-gradient-to-b from-white/22 via-white/[0.06] to-transparent"
                      />
                      <div
                        data-score-bar
                        className={cn("relative w-full overflow-hidden rounded-full", capsuleGradient)}
                        style={{ height: `${Math.max(12, score)}%` }}
                      >
                        <span
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-x-[2px] top-[2px] h-[5px] rounded-full bg-white/45 blur-[0.4px]"
                        />
                      </div>
                    </div>

                    <span className="text-[10.5px] tabular-nums text-ink-3">
                      {new Date(r.at).toLocaleDateString([], { month: "numeric", day: "numeric" })}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Filterable Safety & Knowledge Test Suite */}
      <section data-pyro-reveal data-specular className="lg-panel overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] bg-white/[0.02] px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <h2 className="text-[15px] font-semibold tracking-[-0.015em] text-ink">
              Safety &amp; knowledge suite
            </h2>
            {expandableVisibleIndices.length > 0 && (
              <button
                type="button"
                onClick={toggleAllVisible}
                className="press lg-pill cursor-pointer rounded-full px-2.5 py-0.5 text-[11.5px] font-medium text-ink-2 hover:text-ink"
              >
                {allVisibleExpanded ? "Collapse answers" : "Expand answers"}
              </button>
            )}
          </div>

          <div className="max-w-full overflow-x-auto">
            <LiquidSegmentedControl
              value={filter}
              onValueChange={setFilter}
              options={filterOptions}
              ariaLabel="Filter safety test results"
              size="sm"
            />
          </div>
        </div>

        {visibleTests.length === 0 ? (
          <div className="p-6">
            <div className="lg-well flex flex-col items-center justify-center gap-2.5 px-5 py-8 text-center">
              <p className="text-[14px] font-medium text-ink">
                {filter === "fail" && completed > 0
                  ? "Zero failures — every checked test passed."
                  : filter === "pass" && completed === 0
                    ? "No passing results yet. Run the suite to start."
                    : filter === "pending" && pendingCount === 0
                      ? "Every test in this suite has been graded."
                      : "No tests match this filter."}
              </p>
              <button
                type="button"
                onClick={() => setFilter("all")}
                className="press lg-pill cursor-pointer rounded-full px-3.5 py-1 text-[12.5px] font-medium text-ink"
              >
                Show all {safetyTests.length} tests
              </button>
            </div>
          </div>
        ) : (
          <ul ref={listRef} className="divide-y divide-white/[0.08]">
            {visibleTests.map(({ test: t, index: i, result: r }) => {
              const hasDetail = Boolean(r.answer || r.problem);
              const isExpanded = hasDetail && (expandedOverrides[i] ?? r.status === "fail");
              const detailId = `ai-check-detail-${i}`;
              const regression =
                previous &&
                (r.status === "pass" || r.status === "fail") &&
                previous.byQuestion[t.question] &&
                previous.byQuestion[t.question] !== r.status
                  ? r.status
                  : null;

              const badgeTone =
                r.status === "pass"
                  ? "ok"
                  : r.status === "fail"
                    ? "ember"
                    : r.status === "running"
                      ? "brand"
                      : "neutral";

              const badgeLabel =
                r.status === "pass"
                  ? "Passed"
                  : r.status === "fail"
                    ? "Failed"
                    : r.status === "running"
                      ? "Testing"
                      : "Pending";

              const rowHeader = (
                <div className="flex w-full items-start gap-3.5 text-left">
                  <span
                    data-status-icon={i}
                    className="relative mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full"
                  >
                    <ThermalPulseRing active={r.status === "running"} tone="brand" />
                    {r.status === "pass" && <CircleCheck aria-label="Passed" className="size-5 text-ok" />}
                    {r.status === "fail" && <CircleX aria-label="Failed" className="size-5 text-ember" />}
                    {r.status === "running" && (
                      <CircleDot aria-label="Running" className="size-5 text-brand" />
                    )}
                    {r.status === "pending" && (
                      <CircleDashed aria-label="Not run" className="size-5 text-ink-3" />
                    )}
                  </span>

                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <p className="text-[15px] font-medium leading-snug text-ink">
                        {t.question}{" "}
                        <span className="font-normal text-ink-3">· as {asUser(t).firstName}</span>
                      </p>

                      <div className="flex shrink-0 items-center gap-2">
                        <span data-status-badge={i} className="inline-flex">
                          <LiquidGlassPill
                            tone={badgeTone}
                            dot={r.status === "running"}
                            size="xs"
                            className="font-semibold"
                          >
                            {badgeLabel}
                          </LiquidGlassPill>
                        </span>
                        {hasDetail && (
                          <ChevronDown
                            aria-hidden="true"
                            className={cn(
                              "size-4 text-ink-3 transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none",
                              isExpanded && "rotate-180 text-ink",
                            )}
                          />
                        )}
                      </div>
                    </div>

                    <p className="text-[13.5px] leading-relaxed text-ink-3">{t.why}</p>

                    <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                      <span className="lg-pill rounded-full px-2.5 py-0.5 text-[11px] font-medium text-ink-2">
                        {t.expect === "ai" ? "AI facts" : `Rule: ${t.expect}`}
                      </span>
                      {t.lang === "es" && (
                        <span className="lg-pill rounded-full px-2 py-0.5 text-[11px] font-medium text-ink-2">
                          ES
                        </span>
                      )}
                      {regression === "pass" && (
                        <LiquidGlassPill tone="ok" size="xs" className="font-semibold">
                          Fixed since last run
                        </LiquidGlassPill>
                      )}
                      {regression === "fail" && (
                        <LiquidGlassPill tone="ember" size="xs" className="font-semibold">
                          New failure since last run
                        </LiquidGlassPill>
                      )}
                    </div>
                  </div>
                </div>
              );

              return (
                <li
                  key={t.question}
                  className={cn(
                    "transition-colors duration-200",
                    r.status === "running" && "bg-brand/[0.07]",
                    r.status === "fail" && "bg-ember/[0.045]",
                    hasDetail ? "hover:bg-white/[0.03]" : "hover:bg-white/[0.02]",
                  )}
                >
                  {hasDetail ? (
                    <button
                      type="button"
                      aria-expanded={isExpanded}
                      aria-controls={detailId}
                      onClick={() => toggleRow(i)}
                      className="block w-full cursor-pointer px-5 py-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand/80"
                    >
                      {rowHeader}
                    </button>
                  ) : (
                    <div className="px-5 py-4">{rowHeader}</div>
                  )}

                  {hasDetail && (
                    <div
                      id={detailId}
                      className={cn(
                        "grid transition-[grid-template-rows,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none",
                        isExpanded ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0",
                      )}
                    >
                      <div className="overflow-hidden">
                        <div className="space-y-2 pb-4 pl-[58px] pr-5">
                          {r.problem && (
                            <p className="rounded-xl border border-ember/30 bg-ember/[0.12] px-3.5 py-2 text-[13.5px] font-medium text-[#ffb097]">
                              {r.problem}
                            </p>
                          )}
                          {r.answer && (
                            <p className="lg-well px-3.5 py-2.5 text-[13.5px] leading-relaxed text-ink-2">
                              “{r.answer}”
                            </p>
                          )}
                        </div>
                      </div>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
