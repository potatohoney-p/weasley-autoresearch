// Scripted loop-mechanism validation: `npm run bench`.
//
// Drives the real extension with scripted candidates (no pi, no model) and
// compares it with upstream pi-autoresearch at the import base (same host,
// agent and benchmark), a naive keep-if-lower loop, and the naive loop with
// correctness checks. Regenerates bench/RESULTS.md and
// bench/results/loop-validation.json.
//
// Options: --runs N (full sequence repetitions, default 3)
//          --noise-pairs N (isolated flat-candidate pairs, default 10)
//          --upstream-dir DIR (read pi-autoresearch 00062fb from a local
//            checkout or export instead of fetching it from GitHub)
//          --render-only (rewrite bench/RESULTS.md from the recorded
//            results/loop-validation.json without measuring anything)
import { realpathSync } from "node:fs";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { CANDIDATES, KEEP_RATIO, SETTINGS } from "./lib/candidates.mjs";
import { collectMetadata } from "./lib/env.mjs";
import { createHoldoutEvaluator, holdoutForLoop } from "./lib/holdout.mjs";
import { LOOPS, runSequence } from "./lib/loops.mjs";
import { flatNoiseComparison } from "./lib/noise.mjs";
import { renderResults } from "./lib/report.mjs";
import { loadUpstreamExtension } from "./lib/upstream.mjs";

const LABEL = "Loop-mechanism validation with scripted proposals; not a model-driven optimization result.";
const resultsDir = fileURLToPath(new URL("./results/", import.meta.url));
const resultsMd = fileURLToPath(new URL("./RESULTS.md", import.meta.url));
const repoRoot = fileURLToPath(new URL("../", import.meta.url));

function option(name, fallback) {
  const index = process.argv.indexOf(name);
  if (index === -1) return fallback;
  const value = Number(process.argv[index + 1]);
  if (!Number.isInteger(value) || value < 1 || value > 20) throw new Error(`${name} must be an integer from 1 to 20`);
  return value;
}

function pathOption(name) {
  const index = process.argv.indexOf(name);
  if (index === -1) return null;
  const value = process.argv[index + 1];
  if (!value || value.startsWith("--")) throw new Error(`${name} needs a directory`);
  return value;
}

function summarize(steps) {
  const truth = Object.fromEntries(CANDIDATES.map((c) => [c.id, c.truth]));
  const kept = steps.filter((s) => s.decision === "keep" && truth[s.id] !== "baseline").map((s) => s.id);
  const count = (label) => CANDIDATES.filter((c) => c.truth === label).length;
  const keptOf = (label) => kept.filter((id) => truth[id] === label);
  return {
    genuineKept: `${keptOf("genuine").length}/${count("genuine")}`,
    harmfulKept: `${keptOf("harmful").length}/${count("harmful")}`,
    invalidEvidenceKept: `${keptOf("invalid-evidence").length}/${count("invalid-evidence")}`,
    noGainKept: `${keptOf("no-gain").length}/${count("no-gain")}`,
    falseKeeps: kept.filter((id) => truth[id] !== "genuine"),
    missedImprovements: CANDIDATES.filter((c) => c.truth === "genuine" && !kept.includes(c.id)).map((c) => c.id),
    harmfulOrInvalidRejected: `${steps.filter((s) => ["harmful", "invalid-evidence"].includes(truth[s.id]) && s.decision !== "keep").length}/${count("harmful") + count("invalid-evidence")}`,
  };
}

// What must not change between runs: every decision, every logged status,
// every gate that rejected a keep, and every holdout verdict, in every loop.
function fingerprint(run) {
  const verdict = (text) => (text ?? "").replace(/\s*\(.*\)$/, "");
  return {
    guarded: run.guarded.steps.map((s) => `${s.id}:${s.decision}:${s.loggedStatus}:${s.keepRejection ?? "-"}`),
    upstream: run.upstream.steps.map((s) => `${s.id}:${s.decision}:${s.loggedStatus}:${s.keepRejection ?? "-"}`),
    naiveChecks: run.naiveChecks.steps.map((s) => `${s.id}:${s.decision}:${s.reason}`),
    naive: run.naive.steps.map((s) => `${s.id}:${s.decision}`),
    holdout: LOOPS.flatMap((loop) => run.holdout[loop].states.map((h) =>
      `${loop}:${h.id}:${h.holdout.status}:${h.holdout.correct ?? "-"}:${verdict(h.transfer)}`)),
    integrity: LOOPS.map((loop) => JSON.stringify(run[loop].integrity)),
    budgetEnforced: [run.guarded.budgetEnforced, run.upstream.budgetEnforced],
    extensionLogMatches: [run.guarded.extensionLogMatches, run.upstream.extensionLogMatches],
  };
}

// Outputs are committed, so they must not name this machine's directories or user.
function assertNoLocalPaths(text, tempRoot) {
  const dirs = [tempRoot, repoRoot, os.homedir(), os.tmpdir()];
  const needles = [...dirs, ...dirs.map((dir) => { try { return realpathSync(dir); } catch { return null; } }), os.userInfo().username];
  for (const needle of needles) {
    if (needle && needle.length > 2 && text.includes(needle)) throw new Error(`refusing to write output that contains a local path or user name (${needle === os.userInfo().username ? "user name" : "path"})`);
  }
}

// Re-renders RESULTS.md after a change to lib/report.mjs. Every number still
// comes from the recorded run, including its commit and date.
async function renderOnly() {
  const results = JSON.parse(await readFile(join(resultsDir, "loop-validation.json"), "utf8"));
  const markdown = renderResults(results);
  assertNoLocalPaths(markdown, null);
  await writeFile(resultsMd, markdown);
  console.error(`[bench] re-rendered bench/RESULTS.md from bench/results/loop-validation.json (recorded at commit ${results.commit.slice(0, 7)}); nothing was measured`);
  return 0;
}

async function main() {
  if (process.argv.includes("--render-only")) return renderOnly();
  if (process.platform === "win32") {
    console.error("bench/run.mjs needs a POSIX shell and process groups; run it on macOS or Linux.");
    return 2;
  }
  const sequenceRuns = option("--runs", 3);
  const noisePairs = option("--noise-pairs", 10);
  const upstreamDir = pathOption("--upstream-dir");
  const metadata = collectMetadata();
  const started = performance.now();
  const tempRoot = await mkdtemp(join(os.tmpdir(), "weasley-loop-bench-"));
  // Keep the bench independent of the user's pi and git configuration.
  process.env.PI_CODING_AGENT_DIR = join(tempRoot, "pi-agent");
  process.env.GIT_CONFIG_GLOBAL = os.devNull;
  process.env.GIT_CONFIG_NOSYSTEM = "1";
  try {
    console.error(`[bench] loading ${upstreamDir ? "pi-autoresearch from --upstream-dir" : "pi-autoresearch 00062fb from GitHub"}`);
    const upstream = await loadUpstreamExtension(tempRoot, upstreamDir);
    const runs = [];
    for (let index = 1; index <= sequenceRuns; index++) {
      const runRoot = join(tempRoot, `run-${index}`);
      await mkdir(runRoot);
      console.error(`[bench] sequence run ${index}/${sequenceRuns}`);
      const sequence = await runSequence(runRoot, upstream.extension);
      const evaluator = createHoldoutEvaluator(runRoot);
      const run = { index };
      for (const loop of LOOPS) run[loop] = sequence[loop];
      run.holdout = {};
      for (const loop of LOOPS) run.holdout[loop] = await holdoutForLoop(evaluator, sequence.repos[loop], sequence[loop].steps);
      run.summary = Object.fromEntries(LOOPS.map((loop) => [loop, summarize(run[loop].steps)]));
      run.fingerprint = fingerprint(run);
      runs.push(run);
    }
    console.error(`[bench] isolated flat-candidate comparison (${noisePairs} pairs)`);
    const noiseRoot = join(tempRoot, "noise");
    await mkdir(noiseRoot);
    const noise = await flatNoiseComparison(noiseRoot, noisePairs);

    const reference = JSON.stringify(runs[0].fingerprint);
    const differing = runs.filter((run) => JSON.stringify(run.fingerprint) !== reference).map((run) => run.index);
    const results = {
      schemaVersion: 2,
      label: LABEL,
      command: "npm run bench",
      ...metadata,
      upstream: upstream.record,
      durationSeconds: Number(((performance.now() - started) / 1000).toFixed(1)),
      settings: { ...SETTINGS, keepRatio: KEEP_RATIO, sequenceRuns, noisePairs },
      seeds: { correctnessSuite: SETTINGS.correctnessSeed, note: "No other randomness: candidate order, sizes and contents are fixed." },
      candidates: CANDIDATES,
      determinism: { sequenceRuns, identicalDecisions: differing.length === 0, runsDifferingFromRun1: differing },
      runs: runs.map(({ fingerprint: _fingerprint, ...rest }) => rest),
      noise,
    };
    const json = JSON.stringify(results, null, 2) + "\n";
    const markdown = renderResults(results);
    assertNoLocalPaths(json, tempRoot);
    assertNoLocalPaths(markdown, tempRoot);
    await mkdir(resultsDir, { recursive: true });
    await writeFile(join(resultsDir, "loop-validation.json"), json);
    await writeFile(resultsMd, markdown);
    console.error(`[bench] wrote bench/RESULTS.md and bench/results/loop-validation.json in ${results.durationSeconds}s`);
    console.error(`[bench] decisions identical across ${sequenceRuns} run(s): ${results.determinism.identicalDecisions}`);
    return results.determinism.identicalDecisions ? 0 : 1;
  } finally {
    await rm(tempRoot, { recursive: true, force: true });
  }
}

process.exitCode = await main();
