# Scripted loop-mechanism validation

**Loop-mechanism validation with scripted proposals; not a model-driven optimization result.**

This bench checks the core claim of the extension: the guarded loop keeps verified improvements,
reverts regressions, and refuses keeps that rest on invalid evidence. It also runs upstream
pi-autoresearch, at the commit this fork was imported from, under the same conditions, so the
results show which refusals come from upstream and which from this fork. It runs without pi and
without a model. A script plays the agent and proposes a fixed sequence of candidate
implementations. The results are in [`RESULTS.md`](RESULTS.md) and
[`results/loop-validation.json`](results/loop-validation.json).

## Running it

```bash
npm install            # or: pnpm install --frozen-lockfile
npm run bench          # 350.1 s in the recorded run; macOS or Linux (needs bash, git, POSIX process groups)
```

Options: `npm run bench -- --runs N` repeats the whole sequence N times (default 3), and
`--noise-pairs N` sets the number of pairs in the isolated flat-candidate comparison (default 10).
The command rewrites `RESULTS.md` and `results/loop-validation.json`. It exits 1 if any decision
differs between runs. Temporary repositories are created under the OS temp directory and removed
at the end. Outputs contain no absolute paths; the command refuses to write them if they would.
The run record names the commit it ran from and lists every path `git status` reports outside
`RESULTS.md` and `results/`, including both paths of a rename ([`lib/env.mjs`](lib/env.mjs)), so
a result measured with uncommitted changes to anything else says so.

**Network access.** The upstream loop needs the pi-autoresearch source at
[`00062fb`](https://github.com/davebcn87/pi-autoresearch/commit/00062fb9cc425e71d82e75445dc5b6ad31c32f0e).
By default the command fetches that one commit from GitHub with `git fetch --depth 1`. To run
without network access, pass `--upstream-dir <dir>` with a checkout or `git archive` export of
that commit. Either way, the six extension files must match the SHA-256 values pinned in
[`lib/upstream.mjs`](lib/upstream.mjs), or the command stops. The upstream source is not
copied into this repository.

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

## The four loops

All four loops see the same candidates in lockstep, each in its own temporary repository.

**Guarded loop (this fork).** The real extension, loaded from
`extensions/weasley-autoresearch/index.ts` by a headless stand-in host
([`lib/host.mjs`](lib/host.mjs)). For each candidate the script calls `run_experiment` with
`bash .auto/measure.sh`, then `log_experiment`. `.auto/measure.sh` runs this repository's
`bin/repeat-benchmark.mjs` (1 warmup, 5 measured trials, median, 5 s per trial).
`.auto/checks.sh` runs the correctness suite, and `.auto/config.json` sets `maxIterations` to the
length of the sequence.

**Upstream loop (pi-autoresearch 00062fb, MIT).** The same setup with upstream's
`extensions/pi-autoresearch/index.ts` in place of this fork's: the same host, scripted agent,
`.auto/measure.sh`, `.auto/checks.sh` and budget. Only the extension code differs, so a decision
that differs between the two loops comes from the extension. Two adjustments were needed to load
upstream next to this fork ([`lib/upstream.mjs`](lib/upstream.mjs)): its imports resolve to this
repository's installed pi host packages (0.83; upstream's lockfile pins 0.74), and its
`@sinclair/typebox` import, which those packages no longer install, is mapped to the `Type` that
`@earendil-works/pi-ai` re-exports. The host never validates tool parameters against those
schemas.

In both extension loops, the scripted agent proposes `keep` whenever its claimed runtime is at
most 0.8 times the current best. The claim is the median `run_experiment` parsed or, if there is
none, the first value the candidate's own output printed. The second case makes the agent
credulous on purpose: it tries to keep candidates whose evidence is broken, and the extension's
gates must refuse them. When a keep is refused, or not proposed, the agent logs `crash`,
`checks_failed` or `discard`, as `run_experiment` reported, and the extension reverts the
candidate.

**Naive loop.** One run of the tuning benchmark per candidate, with a 5 s timeout. It reads the
first `runtime_ms` value printed and keeps the candidate if that value is strictly lower than the
best so far. It does not check exit status, timeouts, metric validity or correctness. It commits
with `git add -A && git commit` and reverts with `git checkout -- . && git clean -fd`.

**Naive loop with checks.** The naive loop, plus one rule: a candidate it would keep must also
pass the correctness suite (`test/check.mjs`, the suite `.auto/checks.sh` runs), with exit status
0 within 10 s. The suite takes well under a second for a correct candidate. This loop shows what
correctness checks alone catch.

## What is exercised

- **Repository code:** `/autoresearch` activation (on a clean worktree); `init_experiment`;
  `run_experiment`, with its benchmark-command check, candidate provenance capture, checks and
  timeouts; `log_experiment`, with its keep gates, the Git commit and
  verification in `keep.ts`, the revert of non-kept candidates, and the JSONL log;
  the `maxIterations` budget; and `bin/repeat-benchmark.mjs`, both as a CLI and through its
  `runRepeatedBenchmark` export.
- **Upstream code:** the same tools and budget in pi-autoresearch at `00062fb`, loaded unchanged.
- **Bench code only:** the candidate sequence, the scripted agent (its claim rule and 20%
  margin), the two naive loops, the upstream loader, the holdout runner and the integrity checks.
- **Not exercised:** pi itself, any model, prompts and skills, hooks, the dashboard and widget,
  auto-resume, compaction and the finalize skill. Of this fork's keep gates, the sequence reaches
  only the checks gate and the failed-benchmark gate; the metric-mismatch, candidate-digest and
  same-directory gates are covered by unit tests, not by this bench.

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
  - for the two extension loops, `.auto/log.jsonl` agrees with the logged statuses, and the
    extension refuses one extra run past the budget.
- **Determinism.** Timings vary; decisions must not. The candidates differ from the current best
  by large factors (see the ratio columns in `RESULTS.md`), and in the recorded runs no timing
  noise crossed the 0.8 margin. The full sequence runs 3 times by default; the decisions,
  logged statuses, refusing gates, holdout verdicts and integrity results of all four loops must
  be identical, or the command exits 1.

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
4. **Upstream gets this fork's benchmark command.** Both extension loops run the same
   `.auto/measure.sh`, which uses `bin/repeat-benchmark.mjs` (added in this fork). That holds the
   measurement fixed, so the comparison isolates the extensions' keep gates. Upstream as
   released had no repeated-benchmark runner; a user would have run the workload directly, a
   setup this bench does not run.
5. **The upstream source is fetched and pinned, not vendored.** Copying about 3,900 lines of
   upstream code into `bench/` would duplicate the project this fork came from. Pinning the
   commit and each file's SHA-256 gives the same reproducibility at the cost of one network fetch,
   which `--upstream-dir` avoids.

## Limitations

- Nine scripted candidates on one small CPU-bound function. This validates the mechanism, not the
  quality of any model's proposals or the gains on a real codebase.
- One machine, shared with other jobs while the committed results were produced. Margins were
  sized from the observed spread. The scripted agent compares each candidate's median with a best
  value measured in an earlier series, so load that slows the series that set the best value makes
  a later no-op look faster. Heavier load than in the recorded runs can therefore flip a decision;
  the bench then reports differing runs and exits 1.
- The naive loops are one reasonable naive design (single run, first value, strict comparison).
  Their later decisions, and upstream's, depend on candidate order: one false keep with a low
  claimed value blocks every later candidate.
- The upstream loop isolates the extension code only. It runs with this fork's benchmark runner
  and with newer pi host packages than upstream was developed against (see above). Upstream with
  a `.auto/measure.sh` that runs the workload directly was not run.
- The scripted agent is credulous on purpose (see above). The upstream loop's false keeps show
  which keeps upstream's `log_experiment` lets through, not what a model using upstream would do.
- The duplicate- and missing-metric rejections come from `bin/repeat-benchmark.mjs`. A
  `.auto/measure.sh` that runs the workload directly would not trigger them.
- Benchmark overfitting is not caught by the extension; the holdout shows it after the fact.
- Not run on Windows: the bench relies on POSIX process groups to stop the hanging candidate.
