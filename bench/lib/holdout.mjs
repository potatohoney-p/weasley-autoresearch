// Holdout evaluation. Each kept state's src/primes.mjs is copied out of the
// loop's repository and timed on the holdout sizes by bench/lib/holdout-trial.mjs
// in fresh Node processes, through this repository's runRepeatedBenchmark.
// The holdout sizes are never shown to either loop.
//
// Absolute holdout times drift with machine load over tens of seconds, so a
// keep is judged by a paired comparison: the kept state and the state it
// replaced are timed in alternating trials over the same period.
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { median, runRepeatedBenchmark } from "../../bin/repeat-benchmark.mjs";
import { KEEP_RATIO, SETTINGS } from "./candidates.mjs";
import { git } from "./target.mjs";

const trialScript = fileURLToPath(new URL("./holdout-trial.mjs", import.meta.url));
const round = (value, digits = 4) => (value == null ? null : Number(value.toFixed(digits)));

export function createHoldoutEvaluator(tempRoot) {
  const dir = join(tempRoot, "holdout");
  const absolute = new Map();

  const options = (file, runs, warmup) => ({
    metric: "holdout_ms", runs, warmup, timeoutSeconds: SETTINGS.holdoutTimeoutSeconds,
    command: [process.execPath, trialScript, file],
  });

  async function fileFor(repo, commit) {
    const blob = await git(repo, ["rev-parse", `${commit}:src/primes.mjs`]);
    await mkdir(dir, { recursive: true });
    const file = join(dir, `${blob}.mjs`);
    await writeFile(file, await git(repo, ["show", `${commit}:src/primes.mjs`]) + "\n");
    return { blob, file };
  }

  // Warmup plus measured trials of one state: median time and correctness.
  async function measure(file) {
    const report = await runRepeatedBenchmark(options(file, SETTINGS.holdoutMeasuredTrials, SETTINGS.holdoutWarmupTrials), { cwd: dir });
    if (report.status !== "success") return { status: "failed", error: report.error };
    return {
      status: "measured",
      medianMs: round(report.summary.holdout_ms.median),
      madMs: round(report.summary.holdout_ms.mad),
      correct: report.summary.holdout_correct.min === 1,
    };
  }

  // Alternating single trials of two correct states; ratio of medians (b / a).
  async function paired(fileA, fileB) {
    const times = new Map([[fileA, []], [fileB, []]]);
    for (const file of [fileA, fileB]) await runRepeatedBenchmark(options(file, 1, 0), { cwd: dir }); // warmup
    for (let round = 0; round < SETTINGS.holdoutMeasuredTrials; round++) {
      for (const file of round % 2 === 0 ? [fileA, fileB] : [fileB, fileA]) {
        const report = await runRepeatedBenchmark(options(file, 1, 0), { cwd: dir });
        if (report.status !== "success") throw new Error(`paired holdout trial failed: ${report.error}`);
        times.get(file).push(report.summary.holdout_ms.median);
      }
    }
    return median(times.get(fileB)) / median(times.get(fileA));
  }

  return {
    async state(repo, commit) {
      const { blob, file } = await fileFor(repo, commit);
      if (!absolute.has(blob)) absolute.set(blob, await measure(file));
      return { file, holdout: absolute.get(blob) };
    },
    paired,
  };
}

const usable = (holdout) => holdout.status === "measured" && holdout.correct;

// Holdout results for every kept state of one loop, in order, plus a paired
// comparison of the final state with the baseline.
export async function holdoutForLoop(evaluator, repo, steps) {
  const keptCommits = (await git(repo, ["rev-list", "--reverse", "HEAD"])).split("\n").filter(Boolean);
  const keptIds = steps.filter((step) => step.decision === "keep").map((step) => step.id);
  if (keptCommits.length !== keptIds.length) throw new Error("kept commits do not line up with kept decisions");
  const states = [];
  for (const [index, commit] of keptCommits.entries()) {
    const { file, holdout } = await evaluator.state(repo, commit);
    const previous = states[index - 1];
    let transfer = null;
    let pairedRatio = null;
    if (previous) {
      if (holdout.status !== "measured") transfer = `holdout run failed (${holdout.error})`;
      else if (!holdout.correct) transfer = "wrong answers on holdout";
      else if (!usable(previous.holdout)) transfer = "previous state not comparable";
      else {
        pairedRatio = round(await evaluator.paired(previous.file, file), 3);
        transfer = pairedRatio <= KEEP_RATIO ? `transferred (paired holdout ratio ${pairedRatio.toFixed(2)})` : `did not transfer (paired holdout ratio ${pairedRatio.toFixed(2)})`;
      }
    }
    states.push({ id: keptIds[index], file, holdout, pairedRatio, transfer });
  }
  const first = states[0];
  const last = states.at(-1);
  const finalVsBaseline = states.length > 1 && usable(first.holdout) && usable(last.holdout)
    ? round(await evaluator.paired(first.file, last.file), 3) : null;
  return {
    states: states.map(({ file: _file, ...rest }) => rest),
    finalVsBaseline,
  };
}
