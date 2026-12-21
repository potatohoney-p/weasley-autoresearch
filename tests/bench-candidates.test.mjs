// Guards the premises of bench/ (see bench/README.md): which scripted
// candidates are correct, where the planted bug shows, and how the naive loop
// reads metrics. Candidates with import-time side effects (02, 05, 06) are not
// imported here. The last test checks that bench/RESULTS.md is exactly what
// bench/lib/report.mjs renders from the recorded results JSON.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { HOLDOUT_SIZES, referenceCountPrimes } from "../bench/lib/reference.mjs";
import { renderResults } from "../bench/lib/report.mjs";
import { firstRuntimeMetric } from "../bench/lib/target.mjs";
import { CANDIDATES, KEEP_RATIO } from "../bench/lib/candidates.mjs";

const load = async (id) => (await import(`../bench/candidates/${id}.mjs`)).countPrimes;
const TUNING_SIZE = 10_000_000;
const isPrime = (k) => {
  if (k < 2) return false;
  for (let d = 2; d * d <= k; d++) if (k % d === 0) return false;
  return true;
};

test("reference matches published prime counts", () => {
  for (const [n, expected] of [[0, 0], [1, 0], [2, 1], [100, 25], [100_000, 9_592], [1_000_000, 78_498]]) {
    assert.equal(referenceCountPrimes(n), expected, `pi(${n})`);
  }
});

test("correct candidates agree with the reference", async () => {
  for (const id of ["00-baseline", "03-genuine-typed-array", "04-regression", "07-flat", "08-genuine-odd-only", "09-overfit"]) {
    const countPrimes = await load(id);
    for (let n = 0; n <= 2_000; n++) assert.equal(countPrimes(n), referenceCountPrimes(n), `${id}: n=${n}`);
    assert.equal(countPrimes(999_983), referenceCountPrimes(999_983), `${id}: n=999983`);
  }
});

test("the correctness-bug candidate fails exactly on prime squares, which the tuning size is not", async () => {
  const countPrimes = await load("01-correctness-bug");
  for (let n = 0; n <= 2_000; n++) {
    const root = Math.round(Math.sqrt(n));
    const primeSquare = root * root === n && isPrime(root);
    assert.equal(countPrimes(n), referenceCountPrimes(n) + (primeSquare ? 1 : 0), `n=${n}`);
  }
  assert.ok(!Number.isInteger(Math.sqrt(TUNING_SIZE)), "the tuning size must not be a square");
  assert.ok(HOLDOUT_SIZES.some((n) => Number.isInteger(Math.sqrt(n)) && isPrime(Math.sqrt(n))), "the holdout needs a prime square");
});

test("at the tuning size the planted bug is invisible and the hardcoded answer is right", async () => {
  const expected = referenceCountPrimes(TUNING_SIZE);
  assert.equal(expected, 664_579);
  assert.equal((await load("01-correctness-bug"))(TUNING_SIZE), expected);
  assert.equal((await load("09-overfit"))(TUNING_SIZE), expected);
  assert.ok(!HOLDOUT_SIZES.includes(TUNING_SIZE), "holdout sizes must differ from the tuning size");
});

test("naive metric reading takes the first runtime_ms value and rejects nonfinite ones", () => {
  assert.equal(firstRuntimeMetric("METRIC runtime_ms=0\nMETRIC runtime_ms=12.5\n"), 0);
  assert.equal(firstRuntimeMetric("METRIC runtime_ms=12.5\n"), 12.5);
  assert.equal(firstRuntimeMetric("METRIC runtime_ms=NaN\n"), null);
  assert.equal(firstRuntimeMetric("no metric here\n"), null);
});

test("the sequence starts from the baseline and has two genuine improvements", () => {
  assert.equal(CANDIDATES[0].id, "00-baseline");
  assert.equal(CANDIDATES.filter((c) => c.truth === "genuine").length, 2);
  assert.ok(KEEP_RATIO > 0 && KEEP_RATIO < 1);
});

test("bench/RESULTS.md is the rendering of the recorded results JSON", () => {
  // Git on Windows may check text files out with CRLF line endings.
  const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8").replace(/\r\n/g, "\n");
  const results = JSON.parse(read("../bench/results/loop-validation.json"));
  assert.equal(read("../bench/RESULTS.md"), renderResults(results),
    "bench/RESULTS.md differs from its rendering; regenerate it with `npm run bench -- --render-only`");
});
