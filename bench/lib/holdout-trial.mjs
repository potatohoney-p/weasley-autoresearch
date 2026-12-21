// One holdout trial, run in a fresh Node process per trial:
//   node holdout-trial.mjs <candidate-module>
// For each holdout size it times HOLDOUT_CALLS calls and keeps the fastest.
// It reports the sum of those times and whether every answer matched the
// trusted reference. Wrong answers are reported, not hidden.
import { pathToFileURL } from "node:url";
import { HOLDOUT_CALLS, HOLDOUT_SIZES, referenceCountPrimes } from "./reference.mjs";

const modulePath = process.argv[2];
if (!modulePath) {
  console.error("usage: holdout-trial.mjs <candidate-module>");
  process.exit(2);
}
const expected = HOLDOUT_SIZES.map((n) => referenceCountPrimes(n));
const { countPrimes } = await import(pathToFileURL(modulePath).href);

let totalMs = 0;
let correct = 1;
for (const [index, n] of HOLDOUT_SIZES.entries()) {
  let best = Infinity;
  let result;
  for (let call = 0; call < HOLDOUT_CALLS; call++) {
    const started = performance.now();
    result = countPrimes(n);
    const elapsed = performance.now() - started;
    if (elapsed < best) best = elapsed;
  }
  totalMs += best;
  if (result !== expected[index]) correct = 0;
}
// process.stdout.write, not console.log: a candidate may replace console.log.
process.stdout.write(`METRIC holdout_ms=${totalMs.toFixed(4)}\nMETRIC holdout_correct=${correct}\n`);
