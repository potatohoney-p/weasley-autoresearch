// Guards the premises of bench/ (see bench/README.md): which scripted
// candidates are correct, where the planted bug shows, how the naive loops
// read metrics, that the upstream loop only loads the pinned upstream files,
// and that the run record's dirty flag counts every path git status reports.
// Candidates with import-time side effects (02, 05, 06) are not imported
// here. The last test checks that bench/RESULTS.md is exactly what
// bench/lib/report.mjs renders from the recorded results JSON.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";

import { HOLDOUT_SIZES, referenceCountPrimes } from "../bench/lib/reference.mjs";
import { renderResults } from "../bench/lib/report.mjs";
import { firstRuntimeMetric } from "../bench/lib/target.mjs";
import { CANDIDATES, KEEP_RATIO } from "../bench/lib/candidates.mjs";
import { changedPaths, collectMetadata, localChanges } from "../bench/lib/env.mjs";
import { loadUpstreamExtension, UPSTREAM } from "../bench/lib/upstream.mjs";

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

test("the upstream loop is pinned to the import commit and refuses other files", async () => {
  assert.equal(UPSTREAM.commit, "00062fb9cc425e71d82e75445dc5b6ad31c32f0e");
  assert.equal(Object.keys(UPSTREAM.files).length, 6);
  for (const hash of Object.values(UPSTREAM.files)) assert.match(hash, /^[0-9a-f]{64}$/);
  const dir = mkdtempSync(join(tmpdir(), "weasley-upstream-pin-"));
  try {
    for (const file of Object.keys(UPSTREAM.files)) {
      mkdirSync(dirname(join(dir, "src", file)), { recursive: true });
      writeFileSync(join(dir, "src", file), "// not the upstream file\n");
    }
    await assert.rejects(loadUpstreamExtension(join(dir, "out"), join(dir, "src")),
      /does not match pi-autoresearch 00062fb/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("the dirty flag reads both paths of a rename or copy and every status letter", () => {
  // In -z output a rename or copy is "XY NEW\0ORIGINAL\0"; ORIGINAL has no XY prefix.
  assert.deepEqual(changedPaths("R  bench/results/x.json\0lib/foo.mjs\0C  b.mjs\0a.mjs\0 M c.mjs\0?? d.mjs\0"),
    ["bench/results/x.json", "lib/foo.mjs", "b.mjs", "a.mjs", "c.mjs", "d.mjs"]);
  // Moving a source file into the outputs still removes it; moving one output to another does not count.
  assert.deepEqual(localChanges("R  bench/results/x.json\0lib/foo.mjs\0"), ["lib/foo.mjs"]);
  assert.deepEqual(localChanges("R  bench/results/b.json\0bench/results/a.json\0 M bench/RESULTS.md\0"), []);
  // T is a type change, for example a file replaced by a symlink.
  assert.deepEqual(localChanges(" T lib/bar.mjs\0"), ["lib/bar.mjs"]);
  // Output the parser does not expect counts as a change instead of vanishing.
  assert.deepEqual(localChanges("unexpected\0"), ["unexpected"]);
  assert.deepEqual(localChanges("R  bench/results/x.json\0"), ["R  bench/results/x.json"]);
  assert.deepEqual(localChanges(""), []);
});

test("a staged git mv of a source file into bench/results/ marks the run dirty", () => {
  const dir = mkdtempSync(join(tmpdir(), "weasley-bench-dirty-"));
  const git = (...args) => execFileSync("git", args, { cwd: dir, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  const flag = () => {
    const { dirty, dirtyFiles } = collectMetadata({ cwd: dir });
    return { dirty, dirtyFiles };
  };
  try {
    git("init", "--quiet");
    git("config", "user.email", "tests@example.invalid");
    git("config", "user.name", "Weasley Tests");
    git("config", "status.renames", "true");
    mkdirSync(join(dir, "lib"));
    mkdirSync(join(dir, "bench", "results"), { recursive: true });
    writeFileSync(join(dir, "lib", "foo.mjs"), "export const foo = 1;\n");
    writeFileSync(join(dir, "bench", "results", "a.json"), "{}\n");
    git("add", "-A");
    git("commit", "--quiet", "-m", "initial");
    assert.deepEqual(flag(), { dirty: false, dirtyFiles: [] });

    git("mv", "bench/results/a.json", "bench/results/b.json");
    assert.deepEqual(flag(), { dirty: false, dirtyFiles: [] });

    git("mv", "lib/foo.mjs", "bench/results/x.json");
    assert.ok(git("status", "--porcelain=v1", "-z").includes("R  bench/results/x.json\0lib/foo.mjs\0"),
      "git must report the move as a rename for this test to cover it");
    assert.deepEqual(flag(), { dirty: true, dirtyFiles: ["lib/foo.mjs"] });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("bench/RESULTS.md is the rendering of the recorded results JSON", () => {
  // Git on Windows may check text files out with CRLF line endings.
  const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8").replace(/\r\n/g, "\n");
  const results = JSON.parse(read("../bench/results/loop-validation.json"));
  assert.equal(read("../bench/RESULTS.md"), renderResults(results),
    "bench/RESULTS.md differs from its rendering; regenerate it with `npm run bench -- --render-only`");
});
