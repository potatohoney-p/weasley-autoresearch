# Weasley AutoResearch

> **Origin.** This project is a modified fork of
> [pi-autoresearch](https://github.com/davebcn87/pi-autoresearch) by Tobi Lutke and David Cortés
> (MIT), imported from upstream commit
> [`00062fb`](https://github.com/davebcn87/pi-autoresearch/commit/00062fb9cc425e71d82e75445dc5b6ad31c32f0e)
> (2026-07-15, version 1.6.2). The upstream git history was not carried into this repository.
> pi-autoresearch is itself inspired by [karpathy/autoresearch](https://github.com/karpathy/autoresearch).
> This fork adds evidence checks around keep decisions, a repeated-benchmark runner, and
> lifecycle and timeout handling. See
> [`docs/DIFFERENCES_FROM_UPSTREAM.md`](docs/DIFFERENCES_FROM_UPSTREAM.md).

A [pi](https://pi.dev/) coding-agent extension for optimization loops in a Git repository: the
agent can keep a change only when a fresh, passing benchmark (and the correctness checks, if
configured) backs it, and every other change is reverted.

## Quick demo

From a source checkout. Neither pi nor a model is needed:

```bash
git clone https://github.com/potatohoney-p/weasley-autoresearch.git
cd weasley-autoresearch
npm install
npm test        # unit and finalize suites
npm run bench   # scripted evaluation of the loop (macOS or Linux), about 6 minutes
```

`npm run bench` drives the real extension, and upstream pi-autoresearch at the import commit,
through a baseline and nine scripted candidates and rewrites [`bench/RESULTS.md`](bench/RESULTS.md).
It fetches that one upstream commit from GitHub; `npm run bench -- --upstream-dir <dir>` uses a
local checkout instead ([`bench/README.md`](bench/README.md#running-it)). The repeated-measurement
CLI can also be run on its own:

```bash
# Median of 5 measured runs after 1 warmup; prints "METRIC loop_ms=<median>"
node bin/repeat-benchmark.mjs --metric loop_ms --runs 5 --warmup 1 -- \
  node -e 'const t = performance.now(); let s = 0; for (let i = 0; i < 2e7; i++) s += i; console.log(`METRIC loop_ms=${performance.now() - t}`)'

# A failing trial fails the series: exit 1, "completed 0/3 measured trials. No aggregate emitted."
node bin/repeat-benchmark.mjs --metric loop_ms --runs 3 -- node -e 'process.exit(3)'
```

### Using it with pi

You need pi with a configured model provider, Node.js 22.19 or newer (the `engines` field; CI
tests Node 24), Git, and Bash.

- **Current code:** pi's documentation lists Git sources, so
  `pi install git:github.com/potatohoney-p/weasley-autoresearch` should install this repository
  (append `@<commit>` to pin a reviewed commit). This install path has not been tested for this
  repository.
- **npm:** `pi install npm:weasley-autoresearch` installs release 1.6.3 (2026-08-02). That release
  predates most of the changes listed below, does not include `weasley-benchmark`, and lacks the
  upstream MIT notice. No corrected release has been published.

Start a session from a clean Git worktree:

```text
/autoresearch optimize unit test runtime while preserving correctness
```

The agent writes `.auto/measure.sh`, a benchmark that prints `METRIC name=value` lines, and
optionally `.auto/checks.sh`. It then iterates with `run_experiment` and `log_experiment`.
[`docs/REFERENCE.md`](docs/REFERENCE.md) covers the commands, session files, configuration,
guards, hooks and the `weasley-benchmark` trial contract.

### Running the tests

```bash
npm run test:unit       # Node test runner; needs bash and git on PATH
npm run test:finalize   # finalize integration suite; needs Bash and Unix tools
```

CI runs `pnpm test` on Ubuntu and `pnpm run test:unit` on Windows, both on Node 24. On Windows,
unit tests that depend on POSIX-only behavior are skipped with a stated reason; run the finalize
suite from Git Bash or WSL. See [`CONTRIBUTING.md`](CONTRIBUTING.md). Report security issues as
described in [`SECURITY.md`](SECURITY.md).

**Lockfiles.** `pnpm-lock.yaml` is the authoritative lockfile: CI installs from it with
`pnpm install --frozen-lockfile`, and `package.json` pins pnpm 10.28.2 in `packageManager`.
`package-lock.json` is kept so that `npm install` works in a checkout. Both lock the same direct
devDependencies, `@earendil-works/pi-ai`, `pi-coding-agent` and `pi-tui` 0.83.0, which stand in
for the pi host in the tests and the bench. npm installs `pi-coding-agent`'s own dependencies
from the `npm-shrinkwrap.json` that package ships, so some transitive versions differ between
the two installs.

**Audit findings.** `npm install` prints `npm audit` findings, some rated high or critical. When
checked on 2026-12-22, every finding was in those three devDependencies or their dependencies:
`npm audit --omit=dev` and `pnpm audit --prod` reported none. The published package declares no
dependencies; the three pi packages are optional peer dependencies, provided at runtime by the
pi installation that loads the extension. For most findings, the fix `npm audit` proposes is
version 1.10.0 of `@earendil-works/pi-ai` or `pi-coding-agent`, a major upgrade of the test host
that has not been made.

## What this fork changed

pi-autoresearch provides the loop itself: the `init_experiment`, `run_experiment` and
`log_experiment` tools, the widget and dashboard, auto-resume, hooks and the finalize skill. This
fork adds checks on the evidence behind each keep, and hardens how benchmarks run:

- **Keep gates.** A keep needs a fresh, passing benchmark in the same working directory, the
  exact primary metric that run parsed, passing checks, and an unchanged candidate digest
  (`provenance.ts`, a SHA-256 over HEAD and the working-tree candidate).
- **Verified Git outcomes.** `keep.ts` reads HEAD before staging and requires a new commit to
  advance it. If a commit or log append has an uncertain outcome, the session pauses for manual
  reconciliation instead of retrying.
- **Benchmark execution.** When `.auto/measure.sh` exists, only a complete literal invocation of
  it is accepted (`benchmark-command.ts`). Metric parsing is bounded (`metrics.ts`), timeouts are
  validated before launch, timeouts and cancellation clean up the process group, and output is
  persisted with backpressure.
- **`weasley-benchmark`** (`bin/repeat-benchmark.mjs`): warmups, repeated trials, median and MAD;
  a failed or incomplete series emits no number.
- **Strict activation and configuration.** Existing user changes block activation, and
  malformed configuration fails closed.
- **Tests.** The upstream import had 7 unit test files; there are now 31, alongside the upstream
  finalize suite and the new scripted bench.

At the last commit before the attribution work (`1ef2e6e`), at most 43% of non-lockfile lines are
new or changed relative to upstream; the rest is upstream code.
[`docs/DIFFERENCES_FROM_UPSTREAM.md`](docs/DIFFERENCES_FROM_UPSTREAM.md) lists every commit and
how the share was measured.

## Results

**Loop-mechanism validation with scripted proposals; not a model-driven optimization result.**
[`bench/`](bench/README.md) runs the real extension, with a script in place of the model, through
a baseline and nine fixed candidate implementations of a prime-counting function. Three other
loops see the same candidates, each in its own fresh temporary Git repository:

- **Upstream 00062fb:** pi-autoresearch at the commit this fork was imported from, with the same
  host, scripted agent, benchmark command, checks and budget. Only the extension code differs.
- **Naive + checks:** keeps a candidate whenever one run prints a lower number and the
  correctness suite passes.
- **Naive:** keeps a candidate whenever one run prints a lower number.

The table is taken from the run-1 summary in [`bench/RESULTS.md`](bench/RESULTS.md), which is
generated from [`bench/results/loop-validation.json`](bench/results/loop-validation.json): 3 runs at
commit `9c28d77`, macOS 27.2.1 on Apple M6 (arm64), Node v26.15.1.

| Candidates (9) | This fork | Upstream 00062fb | Naive + checks | Naive |
|---|---|---|---|---|
| Genuine improvements kept | 2/2 | 0/2 | 1/2 | 0/2 |
| Harmful candidates kept (slower, wrong answers, hangs) | 0/3 | 1/3 | 0/3 | 2/3 |
| Candidates kept on invalid evidence (bogus or missing metric) | 0/2 | 1/2 | 1/2 | 1/2 |
| No-gain candidates kept (flat, benchmark overfitting) | 1/2 | 0/2 | 0/2 | 0/2 |
| Final state on the holdout workload, paired with the baseline | `09-overfit`: correct, 5.7x faster | `05-invalid-metric`: correct, 3.4x faster | `05-invalid-metric`: correct, 3.3x faster | `05-invalid-metric`: correct, 3.3x faster |

- This fork refused all 3 keep attempts that rested on broken evidence: one after failed
  correctness checks, and two after `weasley-benchmark` failed the series (a trial timed out; a
  duplicate primary metric). The refused candidates were reverted and never reached a commit.
- Upstream, given the same keep attempts, refused only the first. Its `log_experiment` has the
  correctness-checks gate but no gate on a failed or timed-out benchmark, so it committed the
  hanging candidate and the one with a bogus 0 ms metric. The two refusals upstream does not make
  come from this fork's failed-benchmark gate. Upstream's false keeps then set its best value so
  low that the scripted agent proposed neither genuine improvement.
- Correctness checks alone (naive + checks) kept no harmful candidate. They did keep the
  candidate with the bogus 0 ms metric, whose answers are correct, and so missed the second
  genuine improvement.
- The scripted agent is credulous on purpose: it tries to keep candidates whose benchmark failed,
  using the value the candidate printed. The comparison shows which keeps each extension lets
  through, not what a model would do with either one.
- The regression and the flat candidate were turned away by the scripted agent's 20% keep
  margin, not by the extension: the extension leaves keep or discard to the agent.
- The naive loops and upstream depend on candidate order: one false keep with a low claimed value
  blocks every later candidate. With another order their results would differ.
- Benchmark overfitting was not caught. This fork kept a candidate that hardcodes the tuning
  answer; only the holdout shows that it gained nothing over the state it replaced.
- Decisions, refusing gates, holdout verdicts and Git integrity checks of all four loops were identical in all 3 runs. The holdout speedups were not: each is one
  paired measurement, 5.7x to 5.8x for this fork and 3.3x to 3.4x for the others across the 3 recorded runs. Those three end in the same file, `05-invalid-metric`,
  so their 3.4x and 3.3x differ by timing noise alone. The recorded invocation started at a one-minute load average of 1.35. Heavier load can flip a decision,
  because the scripted agent compares each median with a best value measured in an earlier series; the bench then reports differing runs and exits 1.
- In a separate comparison of a rename-only change, a single-run keep-if-lower rule kept it in
  2 of 10 pairs, and the median-plus-margin rule in 0 of 10. The 2 of 10 is a sampled noise rate
  that changes from one bench invocation to the next, not a deterministic result.

No model or pi host was involved, so these numbers say nothing about how well a model optimizes
real code.

## How it works

```text
run_experiment                                  log_experiment
  check budget, timeouts, benchmark command       keep:     fresh passing run in this directory?
  digest HEAD + candidate (provenance)                      metric == parsed primary metric?
  bash .auto/measure.sh  (process group, timeout)           checks passed? digest unchanged?
  parse METRIC lines while output streams                   git add -A; git commit; HEAD advanced?
  .auto/checks.sh        (own timeout)                      append .auto/log.jsonl
  digest again; record run evidence               other:    append log, then git checkout/clean
                                                            (session files under .auto/ kept)
```

The model decides which change to try and whether to call it a keep. The extension decides whether
the evidence allows that keep, makes the commit or the revert, and records the outcome in
`.auto/log.jsonl`. Every new run, restart or configuration change invalidates earlier evidence.

### Design decisions

1. **Evidence is bound to the bytes that were measured.** The candidate digest is taken before
   the benchmark and compared again after the checks and before the commit. A change seen by
   either comparison disqualifies the run, even if the files are restored later. Trade-off:
   generated files that are not ignored also change the digest, so they must be produced before
   benchmarking or ignored. The snapshots are observational, not an atomic transaction (see
   `docs/REFERENCE.md`).
2. **Uncertain outcomes pause; they do not retry.** If `git commit` times out, or the log append
   throws, Git or the log may already hold the result. The extension reports the verified HEAD,
   pauses, and requires an explicit resume after reconciliation. Trade-off: a person has to step
   in, but the loop never creates duplicate commits or log entries on its own.
3. **A failed or partial series yields no number.** `weasley-benchmark` stops at the first failed
   trial, rejects missing, duplicate or non-finite metrics, and emits an aggregate only for a
   complete series. Trade-off: one flaky trial costs the whole series, but a partial sample can
   never look like a win.

## Limitations

- The keep decision belongs to the agent. The extension does not compare a result with the best
  one or test significance; its confidence score is advisory.
- Benchmark overfitting is not detected (the bench shows this). Keep a holdout workload and
  review kept diffs.
- Benchmarks, checks and hooks run with your permissions. Process cleanup is best effort; on
  Windows only the direct child is terminated. This is not a sandbox.
- The duplicate- and missing-metric protection comes from `weasley-benchmark`. A
  `.auto/measure.sh` that runs a workload directly gets the more permissive `run_experiment`
  parsing described in `docs/REFERENCE.md`.
- There is no end-to-end evaluation with pi and a model; the bench uses scripted proposals on one
  machine.
- The upstream comparison isolates the extension code only: upstream ran with this fork's
  benchmark runner and with newer pi host packages than it was developed against, and the
  sequence reaches only two of this fork's keep gates (see [`bench/README.md`](bench/README.md)).
- The npm release (1.6.3) is out of date, as described above.
- Node 22 is the declared minimum but CI tests only Node 24. There is no type check or lint
  step; the tests load the TypeScript sources through Node's type stripping.

## Credits

- [pi-autoresearch](https://github.com/davebcn87/pi-autoresearch) by Tobi Lutke and David
  Cortés (MIT), which this project is a fork of.
- [karpathy/autoresearch](https://github.com/karpathy/autoresearch), which inspired
  pi-autoresearch.
- [pi](https://pi.dev/), the coding agent this extension runs in.

## License

This repository is under two licenses (SPDX: `Apache-2.0 AND MIT`):

- Code and documentation that come from pi-autoresearch remain under the MIT License,
  Copyright (c) 2026 Tobi Lutke, David Cortés. See
  [`LICENSES/MIT-pi-autoresearch.txt`](LICENSES/MIT-pi-autoresearch.txt).
- Modifications and new files made in this fork are licensed under the Apache License 2.0.
  See [`LICENSE`](LICENSE).

[`NOTICE`](NOTICE) records the origin, and
[`docs/DIFFERENCES_FROM_UPSTREAM.md`](docs/DIFFERENCES_FROM_UPSTREAM.md) lists what changed.
