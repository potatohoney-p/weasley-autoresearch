// The four loops under comparison, run in lockstep over the same candidates,
// each in its own temporary repository.
//
// Extension loops: the real extension (init_experiment, run_experiment,
// log_experiment) loaded by the headless host. `guarded` is this fork's
// extensions/weasley-autoresearch/index.ts; `upstream` is pi-autoresearch at
// the import base 00062fb (see upstream.mjs). Both get the same setup: the
// benchmark is `bash .auto/measure.sh`, which runs this repository's
// bin/repeat-benchmark.mjs (1 warmup trial, 5 measured trials, median), and
// correctness checks run from .auto/checks.sh. The same scripted agent stands
// in for the model in both: it proposes `keep` whenever the claimed runtime is
// at most KEEP_RATIO times the current best, and the extension's gates accept
// or reject that keep. Only the extension code differs between the two.
//
// Naive loop: one run of the tuning benchmark per candidate, the first
// `runtime_ms` value it printed, keep if strictly lower than the best so far.
// No exit-status, timeout, metric-validity or correctness checks.
//
// Naive loop with checks: the naive loop, plus the correctness suite
// (test/check.mjs, the same suite as .auto/checks.sh) must exit 0 within its
// timeout before a candidate is kept.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { CANDIDATES, KEEP_RATIO, SETTINGS } from "./candidates.mjs";
import { createHost, resultText } from "./host.mjs";
import {
  blobOf, createTargetRepo, firstRuntimeMetric, git, readJson, runChecksOnce, runTuningOnce, treeIsClean, writeCandidate,
} from "./target.mjs";

const repeatBenchmark = fileURLToPath(new URL("../../bin/repeat-benchmark.mjs", import.meta.url));
const shellQuote = (value) => `'${value.replaceAll("'", "'\\''")}'`;
const round = (value, digits = 4) => (value == null ? null : Number(value.toFixed(digits)));
// Result keys, in the order the reports show them.
export const LOOPS = ["guarded", "upstream", "naiveChecks", "naive"];
const firstLine = (text) => text.split("\n").find((line) => line.trim())?.replace(/^❌\s*/u, "").trim() ?? "";

async function prepareExtensionRepo(cwd) {
  await mkdir(join(cwd, ".auto"), { recursive: true });
  await writeFile(join(cwd, ".auto", "prompt.md"),
    "# Goal\nReduce runtime_ms of bench/tuning.mjs (countPrimes(10^7)) without breaking test/check.mjs.\n");
  await writeFile(join(cwd, ".auto", "checks.sh"), "#!/usr/bin/env bash\nset -euo pipefail\nnode test/check.mjs\n", { mode: 0o755 });
  // Fixed budget: the baseline plus nine proposals. The extension refuses
  // further runs once this many results are logged.
  await writeFile(join(cwd, ".auto", "config.json"), JSON.stringify({ maxIterations: CANDIDATES.length }) + "\n");
}

async function writeMeasureScript(cwd, id) {
  const lines = [
    "#!/usr/bin/env bash",
    "set -euo pipefail",
    `exec ${shellQuote(process.execPath)} ${shellQuote(repeatBenchmark)} --metric runtime_ms` +
      ` --runs ${SETTINGS.measuredTrials} --warmup ${SETTINGS.warmupTrials}` +
      ` --timeout-seconds ${SETTINGS.trialTimeoutSeconds} --report .auto/trials-${id}.json` +
      ` -- ${shellQuote(process.execPath)} bench/tuning.mjs`,
  ];
  await writeFile(join(cwd, ".auto", "measure.sh"), lines.join("\n") + "\n", { mode: 0o755 });
}

// Trial data from the repeat-benchmark report, without command lines or paths.
async function readTrialReport(cwd, id) {
  try {
    const report = await readJson(join(cwd, ".auto", `trials-${id}.json`));
    return {
      status: report.status,
      error: report.error,
      counts: report.counts,
      measured: report.trials.filter((t) => t.phase === "measured" && t.metrics).map((t) => round(t.metrics.runtime_ms)),
      summary: report.summary?.runtime_ms
        ? Object.fromEntries(Object.entries(report.summary.runtime_ms).map(([k, v]) => [k, typeof v === "number" ? round(v) : v]))
        : null,
    };
  } catch (error) {
    return { status: "missing", error: error.code ?? String(error) };
  }
}

async function naiveStep(state, candidate) {
  const { cwd, withChecks } = state;
  await writeCandidate(cwd, candidate.id);
  const run = await runTuningOnce(cwd, SETTINGS.naiveTimeoutSeconds);
  const claim = firstRuntimeMetric(run.stdout);
  const ratioToBest = state.best === null || claim === null || state.best === 0 ? null : claim / state.best;
  const bestBefore = state.best;
  const lower = claim !== null && (state.best === null || claim < state.best);
  // The loop with checks runs the suite only for a candidate it would keep.
  const checks = withChecks && lower ? await runChecksOnce(cwd, SETTINGS.naiveChecksTimeoutSeconds) : null;
  const keep = lower && (checks === null || checks.passed);
  if (keep) {
    await git(cwd, ["add", "-A"]);
    const staged = await git(cwd, ["diff", "--cached", "--name-only"]);
    if (staged) await git(cwd, ["commit", "--quiet", "-m", candidate.id]);
    state.best = claim;
  } else {
    await git(cwd, ["checkout", "--", "."]);
    await git(cwd, ["clean", "-fdq"]);
  }
  let reason;
  if (keep) reason = candidate.id === "00-baseline" ? "baseline" : "claimed runtime below best";
  else if (claim === null) reason = "no runtime_ms value printed";
  else if (!lower) reason = "claimed runtime not below best";
  else reason = checks.timedOut ? "correctness checks timed out" : "correctness checks failed";
  return {
    id: candidate.id,
    claim: round(claim),
    bestBefore: round(bestBefore),
    ratioToBest: round(ratioToBest, 3),
    exitCode: run.exitCode,
    timedOut: run.timedOut,
    checks,
    decision: keep ? "keep" : "not kept",
    reason,
    treeClean: await treeIsClean(cwd),
    head: await git(cwd, ["rev-parse", "HEAD"]),
  };
}

async function extensionStep(state, candidate, naiveClaim) {
  const { cwd, host } = state;
  await writeCandidate(cwd, candidate.id);
  await writeMeasureScript(cwd, candidate.id);
  const headBefore = await git(cwd, ["rev-parse", "HEAD"]);
  const runResult = await host.call("run_experiment", {
    command: "bash .auto/measure.sh",
    timeout_seconds: SETTINGS.runTimeoutSeconds,
    checks_timeout_seconds: SETTINGS.checksTimeoutSeconds,
  });
  const details = runResult.details ?? {};
  const benchmarkPassed = details.exitCode === 0 && !details.timedOut;
  const parsed = details.parsedPrimary ?? null;
  // The scripted agent's claim: the parsed metric if run_experiment found one,
  // otherwise the first value the candidate's own output printed.
  const claim = parsed ?? naiveClaim;
  const claimSource = parsed !== null ? "run_experiment" : naiveClaim !== null ? "candidate output" : null;
  const threshold = state.best === null ? null : state.best * KEEP_RATIO;
  const ratioToBest = state.best === null || claim === null || state.best === 0 ? null : claim / state.best;
  const bestBefore = state.best;
  const attemptKeep = claim !== null && (threshold === null || claim <= threshold);

  let decision = "not kept";
  let reason;
  let keepRejection = null;
  let loggedStatus;
  if (attemptKeep) {
    const keepResult = await host.call("log_experiment", {
      commit: "0000000", metric: claim, status: "keep", description: candidate.id,
      asi: { hypothesis: candidate.category },
    });
    const text = resultText(keepResult);
    if (!keepResult.isError && /^Logged #/m.test(text)) {
      decision = "keep";
      loggedStatus = "keep";
      reason = state.best === null ? "baseline" : "claimed runtime beat the 20% margin; extension accepted the keep";
      state.best = claim;
    } else {
      keepRejection = firstLine(text);
      reason = `extension rejected keep: ${keepRejection}`;
    }
  } else {
    reason = claim === null ? "no metric to claim"
      : state.best === 0 ? "best so far is 0 ms, so no claim can be at most 0.8 times it"
        : "claimed runtime not at most 0.8 times the best";
  }
  if (decision !== "keep") {
    loggedStatus = !benchmarkPassed ? "crash" : details.checksPass === false ? "checks_failed" : "discard";
    const logResult = await host.call("log_experiment", {
      commit: "0000000", metric: parsed ?? 0, status: loggedStatus, description: candidate.id,
      asi: { hypothesis: candidate.category, rollback_reason: reason },
    });
    if (logResult.isError || !/^Logged #/m.test(resultText(logResult))) {
      throw new Error(`log_experiment(${loggedStatus}) failed for ${candidate.id}: ${firstLine(resultText(logResult))}`);
    }
  }
  return {
    id: candidate.id,
    run: {
      benchmarkPassed,
      timedOut: Boolean(details.timedOut),
      exitCode: details.exitCode ?? null,
      checksPass: details.checksPass ?? null,
      parsedPrimary: round(parsed),
      trials: await readTrialReport(cwd, candidate.id),
    },
    claim: round(claim),
    claimSource,
    bestBefore: round(bestBefore),
    threshold: round(threshold),
    ratioToBest: round(ratioToBest, 3),
    attemptedKeep: attemptKeep,
    keepRejection,
    loggedStatus,
    decision,
    reason,
    treeClean: await treeIsClean(cwd),
    headAdvanced: (await git(cwd, ["rev-parse", "HEAD"])) !== headBefore,
  };
}

// Verifies the repository after a loop: the commits are exactly the kept
// candidates, no rejected candidate's code is reachable, and the tree is clean.
async function integrity(cwd, initialCommit, steps) {
  const kept = steps.filter((step) => step.decision === "keep" && step.id !== "00-baseline").map((step) => step.id);
  const rejected = steps.filter((step) => step.decision !== "keep").map((step) => step.id);
  const commits = (await git(cwd, ["rev-list", "--reverse", `${initialCommit}..HEAD`])).split("\n").filter(Boolean);
  const commitBlobs = [];
  for (const commit of commits) commitBlobs.push(await git(cwd, ["rev-parse", `${commit}:src/primes.mjs`]));
  const keptBlobs = [];
  for (const id of kept) keptBlobs.push(await blobOf(cwd, id));
  const reachable = new Set();
  for (const commit of (await git(cwd, ["rev-list", "HEAD"])).split("\n").filter(Boolean)) {
    reachable.add(await git(cwd, ["rev-parse", `${commit}:src/primes.mjs`]));
  }
  const leaked = [];
  for (const id of rejected) {
    if (reachable.has(await blobOf(cwd, id))) leaked.push(id);
  }
  const lastKept = [...steps].reverse().find((step) => step.decision === "keep");
  return {
    commitsAfterBaseline: commits.length,
    keptCandidates: kept,
    commitsMatchKeptCandidates: commits.length === kept.length && commitBlobs.every((blob, i) => blob === keptBlobs[i]),
    rejectedCodeReachable: leaked,
    headIsLastKept: (await git(cwd, ["rev-parse", "HEAD:src/primes.mjs"])) === await blobOf(cwd, lastKept.id),
    treeCleanAfterEveryStep: steps.every((step) => step.treeClean),
    treeCleanAtEnd: await treeIsClean(cwd),
  };
}

async function startExtensionLoop(cwd, extension) {
  await prepareExtensionRepo(cwd);
  const host = createHost(cwd, extension);
  return { cwd, host, best: null, steps: [] };
}

// After the sequence: the extension must refuse one more run once the budget
// is used, and its log must agree with the statuses the agent logged.
async function finishExtensionLoop(loop, initialCommit) {
  const extra = await loop.host.call("run_experiment", { command: "bash .auto/measure.sh" });
  const budgetEnforced = /Maximum experiments reached/.test(resultText(extra));
  const log = (await readFile(join(loop.cwd, ".auto", "log.jsonl"), "utf8")).split("\n").filter(Boolean).map((line) => JSON.parse(line));
  const loggedStatuses = log.filter((entry) => entry.type !== "config").map((entry) => entry.status);
  return {
    steps: loop.steps,
    budgetEnforced,
    extensionLogMatches: JSON.stringify(loggedStatuses) === JSON.stringify(loop.steps.map((step) => step.loggedStatus)),
    integrity: await integrity(loop.cwd, initialCommit, loop.steps),
  };
}

export async function runSequence(tempRoot, upstreamExtension) {
  const dirs = Object.fromEntries(LOOPS.map((name) => [name, join(tempRoot, name)]));
  const initial = {};
  for (const name of LOOPS) {
    await mkdir(dirs[name]);
    initial[name] = await createTargetRepo(dirs[name]);
  }
  const guarded = await startExtensionLoop(dirs.guarded, undefined);
  const upstream = await startExtensionLoop(dirs.upstream, upstreamExtension);
  const naiveChecks = { cwd: dirs.naiveChecks, withChecks: true, best: null, steps: [] };
  const naive = { cwd: dirs.naive, withChecks: false, best: null, steps: [] };
  try {
    for (const loop of [guarded, upstream]) {
      await loop.host.activate("scripted loop-mechanism validation");
      const init = await loop.host.call("init_experiment", { name: "countPrimes tuning", metric_name: "runtime_ms", metric_unit: "ms", direction: "lower" });
      if (init.isError) throw new Error(`init_experiment failed: ${resultText(init)}`);
    }
    for (const candidate of CANDIDATES) {
      const naiveResult = await naiveStep(naive, candidate);
      naive.steps.push(naiveResult);
      naiveChecks.steps.push(await naiveStep(naiveChecks, candidate));
      guarded.steps.push(await extensionStep(guarded, candidate, naiveResult.claim));
      upstream.steps.push(await extensionStep(upstream, candidate, naiveResult.claim));
    }
    return {
      guarded: await finishExtensionLoop(guarded, initial.guarded),
      upstream: await finishExtensionLoop(upstream, initial.upstream),
      naiveChecks: { steps: naiveChecks.steps, integrity: await integrity(dirs.naiveChecks, initial.naiveChecks, naiveChecks.steps) },
      naive: { steps: naive.steps, integrity: await integrity(dirs.naive, initial.naive, naive.steps) },
      repos: dirs,
    };
  } finally {
    await guarded.host.shutdown();
    await upstream.host.shutdown();
  }
}
