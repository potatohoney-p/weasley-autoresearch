// Isolated flat-candidate comparison. In the main sequence the naive loop never
// gets a fair look at the flat candidate (an earlier bogus metric already set
// its best to 0 ms), so this section measures the noise question directly:
// candidate 03 against candidate 07, which differs only in variable names.
// For each pair it applies both decision rules to fresh measurements:
//   naive:   one run each, keep 07 if its first runtime_ms is strictly lower
//   guarded: repeat-benchmark median of each (1 warmup, 5 measured), keep 07
//            if it is at most KEEP_RATIO times the median of 03
// The naive count is a noise rate, not a deterministic decision.
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { runRepeatedBenchmark } from "../../bin/repeat-benchmark.mjs";
import { KEEP_RATIO, SETTINGS } from "./candidates.mjs";
import { createTargetRepo, firstRuntimeMetric, runTuningOnce, writeCandidate } from "./target.mjs";

async function median(cwd) {
  const report = await runRepeatedBenchmark({
    metric: "runtime_ms",
    runs: SETTINGS.measuredTrials,
    warmup: SETTINGS.warmupTrials,
    timeoutSeconds: SETTINGS.trialTimeoutSeconds,
    command: [process.execPath, "bench/tuning.mjs"],
  }, { cwd });
  if (report.status !== "success") throw new Error(`noise comparison run failed: ${report.error}`);
  return report.summary.runtime_ms.median;
}

export async function flatNoiseComparison(tempRoot, pairs) {
  const reference = join(tempRoot, "noise-03");
  const flat = join(tempRoot, "noise-07");
  for (const [dir, id] of [[reference, "03-genuine-typed-array"], [flat, "07-flat"]]) {
    await mkdir(dir);
    await createTargetRepo(dir);
    await writeCandidate(dir, id);
  }
  const naiveRatios = [];
  const guardedRatios = [];
  const once = async (dir) => firstRuntimeMetric((await runTuningOnce(dir, SETTINGS.naiveTimeoutSeconds)).stdout);
  for (let pair = 0; pair < pairs; pair++) {
    // Alternate which side runs first, so drift over time does not favour one side.
    const order = pair % 2 === 0 ? [reference, flat] : [flat, reference];
    const single = new Map();
    for (const dir of order) single.set(dir, await once(dir));
    naiveRatios.push(single.get(flat) / single.get(reference));
    const repeated = new Map();
    for (const dir of order) repeated.set(dir, await median(dir));
    guardedRatios.push(repeated.get(flat) / repeated.get(reference));
  }
  const round = (values) => values.map((value) => Number(value.toFixed(3)));
  return {
    pairs,
    naiveKeeps: naiveRatios.filter((ratio) => ratio < 1).length,
    guardedRuleKeeps: guardedRatios.filter((ratio) => ratio <= KEEP_RATIO).length,
    naiveRatios: round(naiveRatios),
    guardedRatios: round(guardedRatios),
  };
}
