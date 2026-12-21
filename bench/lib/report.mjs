// Renders bench/RESULTS.md from the results object. Every number in the file
// comes from that object (bench/results/loop-validation.json).
import { HOLDOUT_CALLS, HOLDOUT_SIZES } from "./reference.mjs";

const LOOPS = ["guarded", "upstream", "naiveChecks", "naive"];
const TITLE = { guarded: "This fork", upstream: "Upstream 00062fb", naiveChecks: "Naive + checks", naive: "Naive" };
const HEADING = { guarded: "This fork", upstream: "Upstream pi-autoresearch 00062fb", naiveChecks: "Naive loop with checks", naive: "Naive loop" };

const ms = (value) => (value == null ? "-" : value === 0 ? "0 ms" : `${value.toFixed(value < 1 ? 4 : 2)} ms`);
const yesNo = (value) => (value ? "yes" : "**no**");
const code = (id) => `\`${id}\``;
const list = (ids) => (ids.length ? ids.map(code).join(", ") : "none");
const plural = (count, word) => `${count} ${word}${count === 1 ? "" : "s"}`;
const range = (values, format = ms) => {
  const finite = values.filter((v) => v != null);
  if (!finite.length) return "-";
  const lo = Math.min(...finite);
  const hi = Math.max(...finite);
  return lo === hi ? format(lo) : `${format(lo)} to ${format(hi)}`;
};
const row = (cells) => `| ${cells.join(" | ")} |`;
const separator = (columns) => `|${"---|".repeat(columns)}`;

function extensionMeasurement(step) {
  const t = step.run.trials;
  if (t.status === "success") return ms(t.summary.median);
  if (step.run.timedOut) return "benchmark timed out";
  return `series failed: ${t.error ?? `exit ${step.run.exitCode}`}`;
}

function failureKind(step) {
  if (step.run.checksPass === false) return "correctness checks failed";
  if (step.run.timedOut) return "benchmark timed out";
  const error = step.run.trials.error ?? "";
  if (/exceeded .* seconds/.test(error)) return "a benchmark trial timed out";
  if (/Duplicate METRIC/.test(error)) return "duplicate primary metric";
  if (/Missing primary METRIC/.test(error)) return "missing primary metric";
  return "benchmark failed";
}

function extensionWhy(step, keepRatio) {
  if (step.id === "00-baseline") return "baseline";
  if (step.keepRejection) {
    const gate = step.keepRejection.replace(/\s*(Log as|Re-run|Rerun|Correct metric).*$/, "");
    return `scripted agent tried to keep (claim ${ms(step.claim)}, from ${step.claimSource}); \`log_experiment\` refused: "${gate}"`;
  }
  if (step.decision === "keep") {
    const evidence = step.run.benchmarkPassed ? "" : ` (claim ${ms(step.claim)}, from ${step.claimSource}; the benchmark had failed: ${failureKind(step)})`;
    return `ratio to best ${step.ratioToBest ?? "-"}; \`log_experiment\` committed it${evidence}`;
  }
  if (step.claim === null) return "nothing to claim; logged without a keep attempt";
  if (step.bestBefore === 0) return "best so far is 0 ms, so no claim is at most 0.8 times it; not proposed";
  return `ratio to best ${step.ratioToBest}, above the ${keepRatio} margin; not proposed`;
}

// One short cell per loop for the side-by-side decision table.
function extensionCell(step) {
  if (step.id === "00-baseline") return "kept (baseline)";
  if (step.keepRejection) return `**refused**: ${failureKind(step)}`;
  if (step.decision === "keep") {
    return step.run.benchmarkPassed ? "kept" : `**kept** after a failed benchmark (${failureKind(step)}); claim ${ms(step.claim)} from the candidate's output`;
  }
  if (step.claim === null) return "no metric; not proposed";
  if (step.bestBefore === 0) return "not proposed (best is 0 ms)";
  return `not proposed (ratio ${step.ratioToBest})`;
}

function naiveCell(step) {
  if (step.id === "00-baseline") return "kept (baseline)";
  if (step.decision === "keep") return `kept (${ms(step.claim)}${step.timedOut ? "; process killed at timeout, ignored" : ""})`;
  if (step.claim === null) return "not kept: no value printed";
  if (step.checks && !step.checks.passed) return step.checks.timedOut ? "not kept: checks timed out" : "not kept: checks failed";
  return step.bestBefore === 0 ? "not kept: best is 0 ms" : "not kept: not lower than best";
}

function naiveWhy(step) {
  const parts = [];
  if (step.id === "00-baseline") parts.push("baseline");
  else if (step.claim === null) parts.push("no value printed");
  else parts.push(step.decision === "keep" ? "lower than best" : "not lower than best");
  if (step.timedOut) parts.push("process killed at timeout (ignored)");
  else if (step.exitCode !== 0) parts.push(`exit ${step.exitCode} (ignored)`);
  return parts.join("; ");
}

function holdoutCell(state) {
  const h = state.holdout;
  if (h.status !== "measured") return `failed (${h.error})`;
  return `${ms(h.medianMs)}${h.correct ? "" : ", **wrong answers**"}`;
}

// The kept step that set a loop's best value before `id`.
function setterOf(steps, id) {
  const before = steps.slice(0, steps.findIndex((step) => step.id === id));
  return [...before].reverse().find((step) => step.decision === "keep");
}

export function renderResults(r) {
  const run = r.runs[0];
  const env = r.environment;
  const s = r.settings;
  const up = r.upstream;
  const runsText = plural(s.sequenceRuns, "run");
  const truth = Object.fromEntries(r.candidates.map((c) => [c.id, c.truth]));
  const stepOf = (loop, id) => run[loop].steps.find((step) => step.id === id);
  const out = [];
  const p = (line = "") => out.push(line);
  const finalCell = (loop) => {
    const h = run.holdout[loop];
    const last = h.states.at(-1);
    const speed = h.finalVsBaseline == null ? "no paired comparison with the baseline (not correct or did not finish)"
      : `${(1 / h.finalVsBaseline).toFixed(1)}x faster than the baseline (paired)`;
    return `${code(last.id)}: ${holdoutCell(last)}; ${speed}`;
  };
  const fetched = up.source === "git fetch of the pinned commit";

  p("# Loop-mechanism validation (scripted)");
  p();
  p(`> **${r.label}**`);
  p("> No model or pi host is involved. Every proposal is a fixed file in");
  p("> [`candidates/`](candidates/), and the target is a small prime-counting function. These numbers");
  p("> show how four loops handle nine scripted proposals on one machine. They do not measure how well");
  p("> a model optimizes real code.");
  p();
  p("This file is generated by `npm run bench`; [`README.md`](README.md) explains the design. Do not edit it by hand.");
  p();
  p("## Run record");
  p();
  p(`- Generated: ${r.date} in ${r.durationSeconds} s, from commit \`${r.commit}\`. Local changes other than the bench outputs: ${r.dirty ? `yes (${r.dirtyFiles.join(", ")})` : "none"}.`);
  p(`- Environment: ${env.os} (${env.arch}, ${env.cpu}, ${env.logicalCpus} logical CPUs), Node ${env.node}, git ${env.git}. One-minute load average at start: ${env.loadAverage1mAtStart}; other jobs shared the machine.`);
  p(`- Sequence: the baseline plus ${r.candidates.length - 1} proposals in a fixed order, ${runsText} from fresh temporary repositories. Four loops see the same candidates in lockstep, each in its own repository.`);
  p(`- **${TITLE.guarded}**: this repository's extension (\`extensions/weasley-autoresearch/\`) at the commit above, loaded by the headless host in [\`lib/host.mjs\`](lib/host.mjs).`);
  p(`- **${TITLE.upstream}**: [${up.name}](${up.repository.replace(/\.git$/, "")}) ${up.version} at commit [\`${up.commit.slice(0, 7)}\`](${up.repository.replace(/\.git$/, "")}/commit/${up.commit}) (${up.license}), the commit this fork was imported from. Source: ${fetched ? "fetched from GitHub with git" : "read from `--upstream-dir`"}; all ${Object.keys(up.files).length} extension files matched the SHA-256 values pinned in [\`lib/upstream.mjs\`](lib/upstream.mjs). Same host, scripted agent, \`.auto/measure.sh\`, \`.auto/checks.sh\` and budget as this fork; only the extension code differs. Host packages: ${Object.entries(up.hostPackages).map(([name, version]) => `\`${name}\` ${version}`).join(", ")} (upstream's own lockfile pins 0.74); its \`@sinclair/typebox\` import is mapped to the \`Type\` export of \`@earendil-works/pi-ai\`.`);
  p(`- Extension loops' benchmark: \`.auto/measure.sh\` runs \`bin/repeat-benchmark.mjs\` (added in this fork) with ${s.warmupTrials} warmup and ${s.measuredTrials} measured trials (median) and a ${s.trialTimeoutSeconds} s limit per trial. Each trial is a fresh process that reports the fastest of ${s.callsPerTrial} calls of \`countPrimes(10^7)\`. \`.auto/checks.sh\` runs the correctness suite, and \`.auto/config.json\` sets \`maxIterations: ${r.candidates.length}\`. The scripted agent proposes a keep only if the claimed runtime is at most ${s.keepRatio} times the current best.`);
  p(`- **${TITLE.naive}**: one run of the same tuning script with a ${s.naiveTimeoutSeconds} s timeout; it uses the first \`runtime_ms\` value printed and keeps it if strictly lower than the best. **${TITLE.naiveChecks}**: the same, and a candidate it would keep must also pass the correctness suite (exit 0 within ${s.naiveChecksTimeoutSeconds} s).`);
  p(`- Holdout: sizes ${HOLDOUT_SIZES.map((n) => n.toLocaleString("en-US")).join(", ")}, fastest of ${HOLDOUT_CALLS} calls each, summed. Each state gets ${s.holdoutWarmupTrials} warmup and ${s.holdoutMeasuredTrials} measured fresh-process trials. Answers are checked against a reference implementation outside the loops' repositories.`);
  p(`- Seeds: correctness suite ${r.seeds.correctnessSuite}. ${r.seeds.note}`);
  p();

  p(`## Summary (run 1 of ${s.sequenceRuns})`);
  p();
  p(`Decisions, logged statuses, rejecting gates, holdout verdicts and integrity checks of all four loops were identical across ${runsText === "1 run" ? "the single run" : `all ${runsText}`}: ${yesNo(r.determinism.identicalDecisions)}.`);
  p();
  const sm = run.summary;
  p(row(["", ...LOOPS.map((loop) => TITLE[loop])]));
  p(separator(LOOPS.length + 1));
  p(row(["Genuine improvements kept", ...LOOPS.map((loop) => sm[loop].genuineKept)]));
  p(row(["Harmful candidates kept (slower, wrong answers, hangs)", ...LOOPS.map((loop) => sm[loop].harmfulKept)]));
  p(row(["Candidates kept on invalid evidence (bogus or missing metric)", ...LOOPS.map((loop) => sm[loop].invalidEvidenceKept)]));
  p(row(["No-gain candidates kept (flat, benchmark overfitting)", ...LOOPS.map((loop) => sm[loop].noGainKept)]));
  p(row(["Harmful or invalid-evidence candidates not kept", ...LOOPS.map((loop) => sm[loop].harmfulOrInvalidRejected)]));
  p(row(["False keeps", ...LOOPS.map((loop) => list(sm[loop].falseKeeps))]));
  p(row(["Missed genuine improvements", ...LOOPS.map((loop) => list(sm[loop].missedImprovements))]));
  p(row(["Final state on the holdout", ...LOOPS.map(finalCell)]));
  p();

  // Attribution: which of this fork's refusals upstream also makes.
  const g = run.guarded.steps;
  const refused = g.filter((step) => step.keepRejection);
  const upOf = (step) => stepOf("upstream", step.id);
  const sharedRefusals = refused.filter((step) => upOf(step).keepRejection);
  const upstreamAccepted = refused.filter((step) => upOf(step).decision === "keep");
  const otherwise = refused.filter((step) => !upOf(step).keepRejection && upOf(step).decision !== "keep");
  const upSteps = run.upstream.steps;
  p("## Decisions side by side (run 1)");
  p();
  p("The scripted agent's claim is the median that `run_experiment` parsed, when there is one. Otherwise it is the first value the candidate's own output printed, which is what the naive loops read. \"Refused\" means the scripted agent tried to keep and `log_experiment` rejected it; \"not proposed\" means the agent's 20% margin turned the candidate away before any gate.");
  p();
  p(row(["Candidate", "Category", ...LOOPS.map((loop) => TITLE[loop])]));
  p(separator(LOOPS.length + 2));
  for (const c of r.candidates) {
    p(row([`[${code(c.id)}](candidates/${c.id}.mjs)`, c.category, extensionCell(stepOf("guarded", c.id)), extensionCell(stepOf("upstream", c.id)), naiveCell(stepOf("naiveChecks", c.id)), naiveCell(stepOf("naive", c.id))]));
  }
  p();
  p(`- **Which refusals come from upstream.** This fork refused ${plural(refused.length, "keep attempt")}: ${refused.map((step) => `${code(step.id)} (${failureKind(step)})`).join(", ")}. Given the same attempts, upstream ${up.commit.slice(0, 7)} refused ${sharedRefusals.length ? sharedRefusals.map((step) => `${code(step.id)} (${failureKind(upOf(step))})`).join(", ") : "none"} and accepted ${list(upstreamAccepted.map((step) => step.id))}${otherwise.length ? `; for ${list(otherwise.map((step) => step.id))} it made no keep attempt, because its best value differed by then` : ""}. Upstream's \`log_experiment\` refuses a keep after failed correctness checks but has no gate on a failed or timed-out benchmark, so the claims the agent took from the candidates' own output were committed. The refusals that upstream does not make come from this fork's failed-benchmark gate (with \`bin/repeat-benchmark.mjs\` failing the series); see [\`docs/DIFFERENCES_FROM_UPSTREAM.md\`](../docs/DIFFERENCES_FROM_UPSTREAM.md).`);
  const upMissed = sm.upstream.missedImprovements;
  if (upMissed.length) {
    p(`- **What upstream's false keeps cost.** ${upMissed.map((id) => { const step = stepOf("upstream", id); const setter = setterOf(upSteps, id); return `${code(id)} measured ${ms(step.claim)} when upstream's best was ${ms(step.bestBefore)}, set by ${code(setter.id)}`; }).join("; ")}. So the scripted agent did not propose ${upMissed.length === 1 ? "it" : "them"}. These misses follow from the false keeps and from the candidate order, as the naive loop's do.`);
  }
  const nc = run.naiveChecks.steps;
  const ncChecked = nc.filter((step) => step.checks && !step.checks.passed);
  const ncInvalid = nc.filter((step) => step.decision === "keep" && truth[step.id] === "invalid-evidence");
  p(`- **Correctness checks alone.** The naive loop with checks kept ${plural(nc.filter((step) => step.decision === "keep" && truth[step.id] === "harmful").length, "harmful candidate")}${ncChecked.length ? `; the suite ${ncChecked.map((step) => `${step.checks.timedOut ? `timed out at ${s.naiveChecksTimeoutSeconds} s` : "failed"} for ${code(step.id)}`).join(" and ")}` : ""}. ${ncInvalid.length ? `It kept ${list(ncInvalid.map((step) => step.id))}: its answers are correct, so the suite passes, but its metric is bogus. After that ${list(sm.naiveChecks.missedImprovements)} could not beat the best value.` : "It kept no invalid-evidence candidate."} Checks catch wrong answers and hangs, not invalid metric evidence.`);
  p("- **The agent is credulous on purpose.** It tries to keep candidates whose benchmark failed, using the value the candidate printed. A careful agent would not try these keeps with either extension. The comparison shows which keeps each extension's `log_experiment` lets through, not what a model would do.");
  p();

  p("## Per-candidate detail: this fork and the naive loop (run 1)");
  p();
  const naiveSteps = Object.fromEntries(run.naive.steps.map((step) => [step.id, step]));
  p("| Candidate | Category | Naive: one run | Naive decision | This fork: benchmark | This fork: decision (logged status) | This fork: reason |");
  p("|---|---|---|---|---|---|---|");
  for (const step of g) {
    const c = r.candidates.find((x) => x.id === step.id);
    const n = naiveSteps[step.id];
    p(`| [${code(step.id)}](candidates/${step.id}.mjs) | ${c.category} | ${n.claim == null ? "no value" : ms(n.claim)} | ${n.decision}: ${naiveWhy(n)} | ${extensionMeasurement(step)} | ${step.decision} (\`${step.loggedStatus}\`) | ${extensionWhy(step, s.keepRatio)} |`);
  }
  p();

  p("## Per-candidate detail: upstream 00062fb and the naive loop with checks (run 1)");
  p();
  p("| Candidate | Naive + checks: one run | Naive + checks: correctness suite | Naive + checks: decision | Upstream: benchmark | Upstream: decision (logged status) | Upstream: reason |");
  p("|---|---|---|---|---|---|---|");
  for (const step of upSteps) {
    const n = stepOf("naiveChecks", step.id);
    const checks = n.checks == null ? "not run (not lower)" : n.checks.passed ? "passed" : n.checks.timedOut ? `timed out (${s.naiveChecksTimeoutSeconds} s)` : `failed (exit ${n.checks.exitCode})`;
    const ncChecks = n.claim === null ? "not run (no value)" : checks;
    p(`| [${code(step.id)}](candidates/${step.id}.mjs) | ${n.claim == null ? "no value" : ms(n.claim)} | ${ncChecks} | ${n.decision}: ${n.reason} | ${extensionMeasurement(step)} | ${step.decision} (\`${step.loggedStatus}\`) | ${extensionWhy(step, s.keepRatio)} |`);
  }
  p();

  p("## Holdout (fresh processes; sizes never shown to any loop)");
  p();
  p(`Each keep is compared with the state it replaced in a paired measurement: the two states alternate over ${s.holdoutMeasuredTrials} rounds after one warmup each, so load drift affects both. A keep "transferred" if the paired ratio is at most ${s.keepRatio} and every holdout answer was correct. The "holdout median" column is measured separately for each state, and can drift between states.`);
  p();
  for (const loop of LOOPS) {
    p(`**${HEADING[loop]}**`);
    p();
    p("| Kept state | Holdout median | Verdict |");
    p("|---|---|---|");
    for (const state of run.holdout[loop].states) p(`| ${code(state.id)} | ${holdoutCell(state)} | ${state.transfer ?? "starting point"} |`);
    p();
  }

  p("## Git state integrity (run 1)");
  p();
  const integrity = (loop) => run[loop].integrity;
  const extensionOnly = (loop, value) => (run[loop].budgetEnforced === undefined ? "n/a" : yesNo(value));
  p(row(["Check", ...LOOPS.map((loop) => TITLE[loop])]));
  p(separator(LOOPS.length + 1));
  p(row(["Commits after the baseline commit", ...LOOPS.map((loop) => `${integrity(loop).commitsAfterBaseline}: ${list(integrity(loop).keptCandidates)}`)]));
  p(row(["Those commits hold exactly the kept candidates, in order", ...LOOPS.map((loop) => yesNo(integrity(loop).commitsMatchKeptCandidates))]));
  p(row(["Code of a candidate that was not kept, reachable from HEAD", ...LOOPS.map((loop) => list(integrity(loop).rejectedCodeReachable))]));
  p(row(["HEAD holds the last kept candidate", ...LOOPS.map((loop) => yesNo(integrity(loop).headIsLastKept))]));
  p(row(["Working tree clean after every step", ...LOOPS.map((loop) => yesNo(integrity(loop).treeCleanAfterEveryStep))]));
  p(row(["`.auto/log.jsonl` statuses match the logged decisions", ...LOOPS.map((loop) => extensionOnly(loop, run[loop].extensionLogMatches))]));
  p(row(["Extension refused one more run once the budget was used", ...LOOPS.map((loop) => extensionOnly(loop, run[loop].budgetEnforced))]));
  p();

  p(`## Timing spread across ${runsText}`);
  p();
  p("Timings vary between runs; the decisions above did not. \"Ratio to best\" is the claim divided by the loop's best value at that point (the agent's margin is 0.8). Upstream's ratios use upstream's own best values, which differ from this fork's after its first false keep.");
  p();
  p("| Candidate | This fork: median | This fork: ratio to best | Upstream: median | Upstream: ratio to best | Naive: single run | Naive: ratio to best |");
  p("|---|---|---|---|---|---|---|");
  const ratio = (v) => v.toFixed(3);
  const measuredRatio = (step) => (step.claimSource === "run_experiment" ? step.ratioToBest : null);
  for (const c of r.candidates) {
    const steps = (loop) => r.runs.map((x) => x[loop].steps.find((step) => step.id === c.id));
    const fork = steps("guarded");
    const upstream = steps("upstream");
    const n = steps("naive");
    p(`| ${code(c.id)} | ${range(fork.map((step) => step.run.trials.summary?.median ?? null))} | ${range(fork.map(measuredRatio), ratio)} | ${range(upstream.map((step) => step.run.trials.summary?.median ?? null))} | ${range(upstream.map(measuredRatio), ratio)} | ${range(n.map((step) => step.claim))} | ${range(n.map((step) => step.ratioToBest), ratio)} |`);
  }
  const closestFor = (loop) => r.runs.flatMap((x) => x[loop].steps
    .filter((step) => step.claimSource === "run_experiment" && step.ratioToBest != null && step.id !== "00-baseline")
    .map((step) => ({ id: step.id, ratio: step.ratioToBest, distance: Math.abs(Math.log(step.ratioToBest / s.keepRatio)) })))
    .sort((a, b) => a.distance - b.distance)[0];
  const closest = ["guarded", "upstream"].map((loop) => [loop, closestFor(loop)]).filter(([, value]) => value);
  if (closest.length) {
    p();
    p(`Closest decision to the margin (threshold ${s.keepRatio}): ${closest.map(([loop, c]) => `${TITLE[loop].toLowerCase()} ${code(c.id)} at ratio ${c.ratio} (a ${((Math.exp(c.distance) - 1) * 100).toFixed(0)}% gap)`).join("; ")}.`);
  }
  p();

  const nz = r.noise;
  p("## Flat candidate in isolation (noise)");
  p();
  p("In the sequence, the naive loop's best value was already 0 ms (see `05-invalid-metric`) when `07-flat` arrived, so the flat candidate never got a fair naive comparison there. This section compares `07-flat`, which only renames variables, with `03-genuine-typed-array` directly. Each pair uses fresh measurements and alternates which side runs first.");
  p();
  p(`- Naive rule (one run each, keep if strictly lower): kept the no-op change in **${nz.naiveKeeps} of ${nz.pairs}** pairs. Ratios 07/03: ${nz.naiveRatios.join(", ")}.`);
  p(`- Guarded rule (median of ${s.measuredTrials} runs after ${s.warmupTrials} warmup, keep if at most ${s.keepRatio}): kept it in **${nz.guardedRuleKeeps} of ${nz.pairs}** pairs. Ratios: ${nz.guardedRatios.join(", ")}.`);
  p();
  p("The naive count is a noise rate, and it changes from run to run. It is not one of the deterministic decisions above.");
  p();

  // Conclusions are derived from run 1; with identical decisions they hold for every run.
  const invalidAttemptsAccepted = g.filter((step) => step.attemptedKeep && step.decision === "keep" && ["harmful", "invalid-evidence"].includes(truth[step.id]));
  const marginRejected = g.filter((step) => !step.attemptedKeep && step.claim !== null && step.id !== "00-baseline");
  const overfit = g.find((step) => step.id === "09-overfit");
  const naiveFirstBogus = run.naive.steps.find((step) => step.decision === "keep" && step.claim === 0);
  p("## What this shows, and what it does not");
  p();
  p(`- **Evidence gates.** In this fork, the scripted agent tried to keep ${plural(g.filter((step) => step.attemptedKeep && step.id !== "00-baseline").length, "candidate")}. \`log_experiment\` refused ${refused.length} of them: ${refused.map((step) => `${code(step.id)} (${failureKind(step)})`).join(", ")}. ${invalidAttemptsAccepted.length === 0 ? "None of the harmful or invalid-evidence candidates it tried to keep got through." : `It accepted ${list(invalidAttemptsAccepted.map((step) => step.id))}.`} The refused candidates were logged as \`crash\` or \`checks_failed\`, reverted by the extension, and never reached a commit.`);
  p(`- **What the fork adds over upstream, on this sequence.** Upstream ${up.commit.slice(0, 7)} makes ${sharedRefusals.length} of these ${refused.length} refusals${sharedRefusals.length ? ` (${sharedRefusals.map((step) => `${code(step.id)}, ${failureKind(upOf(step))}`).join("; ")})` : ""}. It accepted ${list(upstreamAccepted.map((step) => step.id))}, kept ${sm.upstream.genuineKept} genuine improvements, and ended on ${code(run.holdout.upstream.states.at(-1).id)}. The sequence does not exercise the fork's other keep gates (a metric that differs from the parsed one, a candidate changed between measuring and keeping, no run in the current directory).`);
  p(`- **The keep margin is the agent's, not the extension's.** Neither extension compares a result with the best one; both leave keep or discard to the agent. In this fork, ${list(marginRejected.map((step) => step.id))} were turned away by the scripted agent's 20% margin, not by an extension gate.`);
  p("- **The metric gates rely on `bin/repeat-benchmark.mjs`.** It fails a series on a duplicate or missing primary metric. Both extension loops use it here. If `.auto/measure.sh` runs the workload directly, `run_experiment` keeps the last of several values and, when no metric was parsed, accepts a value the agent types in (both documented in [`docs/REFERENCE.md`](../docs/REFERENCE.md)). No loop in this bench runs the workload directly.");
  p(`- **Benchmark overfitting is not caught.** ${overfit?.decision === "keep" ? "This fork kept `09-overfit`, which hardcodes the answer for the tuning size. Its tuning time fell to almost zero, and only the holdout shows that nothing got faster." : "`09-overfit` was not kept by this fork in this run."} Use a holdout workload, or review kept diffs, to catch this.`);
  if (naiveFirstBogus) {
    p(`- **The naive loops depend on candidate order.** Once the naive loop accepted the bogus 0 ms value from ${code(naiveFirstBogus.id)}, no later candidate could beat its best value. It also missed ${list(sm.naive.missedImprovements)}, which were not lower than an earlier false keep or arrived after the bogus value. A different order would give different results for the naive loops and for upstream.`);
  }
  p("- **One machine, shared with other jobs.** The margins leave room for the timing spread seen here (see the closest decisions above). The scripted agent compares each median with a best value measured in an earlier series, so heavier load during that earlier series can let a later no-op pass the margin. The bench would then report differing runs and exit with status 1.");
  p();
  return out.join("\n");
}
