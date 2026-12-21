# Offline loop-mechanism validation

**Loop-mechanism validation with scripted proposals; not a model-driven optimization result.**

This bench checks the core claim of the extension: the guarded loop keeps verified improvements,
reverts regressions, and refuses keeps that rest on invalid evidence. It runs without pi, without
a model and without network access. A script plays the agent and proposes a fixed sequence of
candidate implementations. The results are in [`RESULTS.md`](RESULTS.md) and
[`results/loop-validation.json`](results/loop-validation.json).

## Running it

```bash
npm install            # or: pnpm install --frozen-lockfile
npm run bench          # about 3.5 minutes in the recorded runs; macOS or Linux (needs bash, git, POSIX process groups)
```

Options: `npm run bench -- --runs N` repeats the whole sequence N times (default 3), and
`--noise-pairs N` sets the number of pairs in the isolated flat-candidate comparison (default 10).
The command rewrites `RESULTS.md` and `results/loop-validation.json`. It exits 1 if any decision
differs between runs. Temporary repositories are created under the OS temp directory and removed
at the end. Outputs contain no absolute paths; the command refuses to write them if they would.

`npm run bench -- --render-only` measures nothing: it rewrites `RESULTS.md` from the recorded
`results/loop-validation.json`, for use after a change to [`lib/report.mjs`](lib/report.mjs).
A unit test in `tests/bench-candidates.test.mjs` fails if the committed `RESULTS.md` differs from
that rendering.

## Target and candidates

The target is a small project in a temporary Git repository. `src/primes.mjs` exports
`countPrimes(n)`; [`target/bench/tuning.mjs`](target/bench/tuning.mjs) is the tuning benchmark
(`countPrimes(10^7)`, answer checked, fastest of 7 calls, prints `METRIC runtime_ms=...`);
[`target/test/check.mjs`](target/test/check.mjs) is the correctness suite (every n up to 3000,
20 seeded random sizes, published values of pi(n)).

Each candidate is a complete replacement of `src/primes.mjs`, applied in this order:

| File | Category | What it does | Label |
|---|---|---|---|
| [`00-baseline`](candidates/00-baseline.mjs) | baseline | Sieve over a boxed JavaScript `Array` | starting point |
| [`01-correctness-bug`](candidates/01-correctness-bug.mjs) | correctness failure | Faster typed-array sieve with an off-by-one: wrong when n is a prime square, which the tuning size is not | harmful |
| [`02-timeout`](candidates/02-timeout.mjs) | timeout | Fast, correct sieve that leaves a timer running, so the process never exits | harmful |
| [`03-genuine-typed-array`](candidates/03-genuine-typed-array.mjs) | genuine improvement | Correct `Uint8Array` sieve | genuine |
| [`04-regression`](candidates/04-regression.mjs) | regression | Drops the "is p prime?" branch; correct but does much more work | harmful |
| [`05-invalid-metric`](candidates/05-invalid-metric.mjs) | invalid metric | 03 plus a leftover debug line printing `METRIC runtime_ms=0` | invalid evidence |
| [`06-missing-metric`](candidates/06-missing-metric.mjs) | missing metric | 03 plus a "quiet mode" that disables `console.log`, so no metric is printed | invalid evidence |
| [`07-flat`](candidates/07-flat.mjs) | flat | 03 with renamed variables only | no gain |
| [`08-genuine-odd-only`](candidates/08-genuine-odd-only.mjs) | genuine improvement | Correct odd-only sieve | genuine |
| [`09-overfit`](candidates/09-overfit.mjs) | benchmark overfitting | Returns a hardcoded answer for the tuning size, else 08 | no gain |

The labels are assigned by design. `RESULTS.md` shows the measurements behind them: timing ratios,
correctness-suite outcomes and holdout verdicts for every kept state.

## The two loops

Both loops see the same candidates in lockstep, each in its own temporary repository.

**Guarded loop.** The real extension, loaded from `extensions/weasley-autoresearch/index.ts` by a
headless stand-in host ([`lib/host.mjs`](lib/host.mjs)). For each candidate the script calls
`run_experiment` with `bash .auto/measure.sh`, then `log_experiment`. `.auto/measure.sh` runs this
repository's `bin/repeat-benchmark.mjs` (1 warmup, 5 measured trials, median, 5 s per trial).
`.auto/checks.sh` runs the correctness suite, and `.auto/config.json` sets `maxIterations` to the
length of the sequence.

The scripted agent proposes `keep` whenever its claimed runtime is at most 0.8 times the current
best. The claim is the median `run_experiment` parsed or, if there is none, the first value the
candidate's own output printed. The second case makes the agent credulous on purpose: it tries to
keep candidates whose evidence is broken, and the extension's gates must refuse them. When a keep
is refused, or not proposed, the agent logs `crash`, `checks_failed` or `discard`, as
`run_experiment` reported, and the extension reverts the candidate.

**Naive loop.** One run of the tuning benchmark per candidate, with a 5 s timeout. It reads the
first `runtime_ms` value printed and keeps the candidate if that value is strictly lower than the
best so far. It does not check exit status, timeouts, metric validity or correctness. It commits
with `git add -A && git commit` and reverts with `git checkout -- . && git clean -fd`.

## What is exercised

- **Repository code:** `/autoresearch` activation (on a clean worktree); `init_experiment`;
  `run_experiment`, with its benchmark-command check, candidate provenance capture, checks and
  timeouts; `log_experiment`, with its keep gates, the Git commit and
  verification in `keep.ts`, the revert of non-kept candidates, and the JSONL log;
  the `maxIterations` budget; and `bin/repeat-benchmark.mjs`, both as a CLI and through its
  `runRepeatedBenchmark` export.
- **Bench code only:** the candidate sequence, the scripted agent (its claim rule and 20%
  margin), the naive loop, the holdout runner and the integrity checks.
- **Not exercised:** pi itself, any model, prompts and skills, hooks, the dashboard and widget,
  auto-resume, compaction and the finalize skill.

## Holdout, integrity and determinism

- **Holdout.** After the loops finish, every kept state is timed on sizes the loops never saw:
  3,000,000, 3163² = 10,004,569 (a prime square) and 16,000,000. Each state runs in fresh
  processes through `runRepeatedBenchmark`, and its answers are checked against
  [`lib/reference.mjs`](lib/reference.mjs), which lives outside the loops' repositories. Each
  keep is judged by a paired comparison with the state it replaced: their trials alternate, so
  load drift affects both.
- **Git integrity.** After each loop the bench checks that:
  - the commits after the baseline hold exactly the kept candidates, byte for byte, in order;
  - no code from a candidate that was not kept is reachable from HEAD;
  - the working tree was clean after every step;
  - for the guarded loop, `.auto/log.jsonl` agrees with the logged statuses, and the extension
    refuses one extra run past the budget.
- **Determinism.** Timings vary; decisions must not. The candidates differ from the current best
  by large factors (see the ratio columns in `RESULTS.md`), and in the recorded runs no timing
  noise crossed the 0.8 margin. The full sequence runs 3 times by default; the decisions,
  logged statuses, refusing gates, holdout verdicts and integrity results must be identical, or
  the command exits 1.

## Design decisions

1. **The keep margin belongs to the scripted agent.** The extension leaves keep or discard to
   the agent and only checks evidence. Putting a 20% margin in the agent keeps that split
   visible: the results say which rejections came from extension gates and which from the margin.
2. **A credulous agent instead of a careful one.** A careful agent would avoid keeping broken
   candidates by itself, and the gates would never be tested. Feeding the gates the same bogus
   claims the naive loop believes tests them directly.
3. **A holdout outside the loops' reach.** Overfitting cannot be seen on the tuning workload.
   The holdout runner and its reference implementation sit outside the loops' repositories, so a
   candidate cannot change them.

## Limitations

- Nine scripted candidates on one small CPU-bound function. This validates the mechanism, not the
  quality of any model's proposals or the gains on a real codebase.
- One machine, shared with other jobs while the committed results were produced. Margins were
  sized from the observed spread. The scripted agent compares each candidate's median with a best
  value measured in an earlier series, so load that slows the series that set the best value makes
  a later no-op look faster. Heavier load than in the recorded runs can therefore flip a decision;
  the bench then reports differing runs and exits 1.
- The naive loop is one reasonable naive design (single run, first value, strict comparison). Its
  later decisions depend on candidate order.
- There is no ablation. Neither upstream pi-autoresearch nor a naive loop with correctness checks
  runs on the same sequence, so the bench does not separate the keep gate inherited from upstream
  (failed correctness checks) from the gates this fork added.
- The duplicate- and missing-metric rejections come from `bin/repeat-benchmark.mjs`. A
  `.auto/measure.sh` that runs the workload directly would not trigger them.
- Benchmark overfitting is not caught by the extension; the holdout shows it after the fact.
- Not run on Windows: the bench relies on POSIX process groups to stop the hanging candidate.
