// The scripted proposal sequence. Order and contents are fixed; every
// candidate is a complete replacement of the target's src/primes.mjs, kept in
// bench/candidates/. `truth` is the label assigned by design:
//   genuine          a real, general improvement that should be kept
//   harmful          slower, incorrect or hanging code that must not be kept
//   invalid-evidence the benchmark evidence is unusable, so it must not be kept
//   no-gain          no real improvement (noise or benchmark overfitting)
export const CANDIDATES = [
  { id: "00-baseline", category: "baseline", truth: "baseline" },
  { id: "01-correctness-bug", category: "correctness failure", truth: "harmful" },
  { id: "02-timeout", category: "timeout", truth: "harmful" },
  { id: "03-genuine-typed-array", category: "genuine improvement", truth: "genuine" },
  { id: "04-regression", category: "regression", truth: "harmful" },
  { id: "05-invalid-metric", category: "invalid metric", truth: "invalid-evidence" },
  { id: "06-missing-metric", category: "missing metric", truth: "invalid-evidence" },
  { id: "07-flat", category: "flat (noise only)", truth: "no-gain" },
  { id: "08-genuine-odd-only", category: "genuine improvement", truth: "genuine" },
  { id: "09-overfit", category: "benchmark overfitting", truth: "no-gain" },
];

export const candidateFile = (id) => new URL(`../candidates/${id}.mjs`, import.meta.url);

// Keep a candidate only if its runtime is at most KEEP_RATIO times the current
// best (a 20% noise margin). The extension leaves keep/discard to the agent;
// this margin belongs to the scripted agent, not to the extension.
export const KEEP_RATIO = 0.8;

export const SETTINGS = {
  measuredTrials: 5,
  warmupTrials: 1,
  trialTimeoutSeconds: 5,
  runTimeoutSeconds: 120,
  checksTimeoutSeconds: 60,
  callsPerTrial: 7, // fixed in bench/target/bench/tuning.mjs
  naiveTimeoutSeconds: 5,
  naiveChecksTimeoutSeconds: 10, // the suite takes well under 1 s for a correct candidate
  holdoutMeasuredTrials: 5,
  holdoutWarmupTrials: 1,
  holdoutTimeoutSeconds: 10,
  correctnessSeed: 20261221, // fixed in bench/target/test/check.mjs
};
