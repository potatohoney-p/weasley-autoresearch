# Differences from upstream

This repository is a modified fork of
[pi-autoresearch](https://github.com/davebcn87/pi-autoresearch). This page records where the
code came from, how much of it has changed, and which changes were made in this fork.

## Upstream

| | |
|---|---|
| Project | [davebcn87/pi-autoresearch](https://github.com/davebcn87/pi-autoresearch) (npm package `pi-autoresearch`) |
| License | MIT, "Copyright (c) 2026 Tobi Lutke, David Cortés". Full text: [`LICENSES/MIT-pi-autoresearch.txt`](../LICENSES/MIT-pi-autoresearch.txt) |
| Import base | upstream commit [`00062fb9cc425e71d82e75445dc5b6ad31c32f0e`](https://github.com/davebcn87/pi-autoresearch/commit/00062fb9cc425e71d82e75445dc5b6ad31c32f0e), 2026-07-15, package version 1.6.2 (tag `v1.6.2` plus one fix) |
| Imported in | this repository's root commit `22edc2f`, 2026-08-01 |
| Upstream history | not carried over. The root commit contains the upstream tree as one commit; upstream's commits and contributors are only visible in the upstream repository. |

pi-autoresearch states that it is inspired by
[karpathy/autoresearch](https://github.com/karpathy/autoresearch). It does not contain code from
that project.

### What the import commit changed

The root commit `22edc2f` is the upstream tree with the name `pi-autoresearch` replaced by
`weasley-autoresearch` and `extensions/pi-autoresearch/` renamed to
`extensions/weasley-autoresearch/`. After the normalization described below, 9,379 of its 9,390
non-lockfile lines match upstream (99.9%). The import also:

- removed the upstream `LICENSE` file and the `author`, `license`, `homepage`, `bugs` and
  `repository` fields from `package.json`;
- deleted every `"license"` line from `package-lock.json`, which left that file as invalid JSON.
  The lockfile was regenerated, with all license fields and valid JSON, in `4018f8b`, so no
  manual restoration is needed. Checked on 2026-12-21: the current `package-lock.json` parses,
  all 237 package entries have a `license` field, the 78 entries with the same path and version
  as in the upstream lockfile at `00062fb` have the same license value, and
  `npm install --package-lock-only` leaves the file unchanged;
- added a UTF-8 byte order mark to the 14 files whose text contained `pi-autoresearch`. Three
  of them were fixed later; the remaining 11 BOMs were removed on 2026-12-21.

Commit `4018f8b` (2026-08-02, the source of npm `weasley-autoresearch@1.6.3`) then added an
Apache-2.0 `LICENSE` and a `NOTICE` that did not mention the upstream project. The upstream MIT
notice was restored on 2026-12-21 (`LICENSES/`, `NOTICE`, README, `package.json`).

## How the comparison was measured

[`docs/compare_upstream.py`](compare_upstream.py) compares two `git archive` exports:

- upstream paths `extensions/pi-autoresearch/` are mapped to `extensions/weasley-autoresearch/`;
- text is normalized (UTF-8 BOM removed, CRLF to LF, trailing whitespace stripped,
  `pi-autoresearch` replaced by `weasley-autoresearch` on the upstream side), and non-lockfile
  JSON is re-serialized with sorted keys;
- per file, lines are matched with Python `difflib.SequenceMatcher(autojunk=False)` "equal"
  opcodes. A line counts as matching upstream only if it is unchanged.

A modified line counts as new, so "new or changed" is an upper bound on the text written for
this fork. The script's docstring contains the exact commands; the run below used Python 3.14
on upstream `00062fb` and this repository at `1ef2e6e` (main, 2026-10-29, before the
attribution changes). A second run with Python 3.12 on macOS 27 (arm64) printed the same
numbers. Lockfiles are reported separately and excluded from the totals.

| Area at `1ef2e6e` | Lines | Matching upstream | Share upstream | New or changed |
|---|---:|---:|---:|---:|
| Runtime source (`extensions/`, `bin/`) | 5,143 | 3,310 | 64.4% | 1,833 (35.6%) |
| Tests (`tests/`) | 5,892 | 2,202 | 37.4% | 3,690 (62.6%) |
| Skills (`skills/`) | 1,241 | 1,203 | 96.9% | 38 (3.1%) |
| Dashboard template (`assets/`) | 1,449 | 1,448 | 99.9% | 1 (0.1%) |
| Docs and metadata (README, CHANGELOG, LICENSE, NOTICE, community files, `package.json`, `.gitignore`) | 1,030 | 249 | 24.2% | 781 (75.8%) |
| CI workflows (`.github/`) | 105 | 61 | 58.1% | 44 (41.9%) |
| **Total excluding lockfiles** | **14,860** | **8,473** | **57.0%** | **6,387 (43.0%)** |
| Lockfiles (not in total) | 4,668 | 2,635 | 56.4% | 2,033 (43.6%) |

**Fork-authored share:** at `1ef2e6e`, at most 43.0% of non-lockfile lines (6,387 of 14,860) are
new or changed relative to upstream. The standard Apache-2.0 `LICENSE` text, which was not
written for this fork, accounts for 183 of them; excluding `LICENSE` (188 lines) the share is
42.3% (6,204 of 14,672).

## Changes made in this fork

All non-merge commits after the import, from `git log --no-merges --numstat 22edc2f..1ef2e6e`.
"Files" counts every changed file; "+" and "-" exclude the lockfiles (`4018f8b` also changed the
lockfiles by +2,416/-828 lines and `8221f4d` by +3/-0). The three merge commits (`aa087f8`,
`a989dbb`, `1ef2e6e`) are not listed. As a cross-check, the net
`git diff --shortstat 22edc2f 1ef2e6e`, excluding lockfiles, is 53 files, +6,400/-964.

| Commit | Date | Summary | Files | + | - |
|---|---|---|---:|---:|---:|
| `4018f8b` | 2026-08-02 | Launch Weasley AutoResearch open-source edition | 18 | 707 | 422 |
| `6fe4bb4` | 2026-10-20 | fix: require valid benchmark evidence for experiment outcomes | 6 | 236 | 18 |
| `ea20f4c` | 2026-10-20 | fix: pass finalize paths as portable Node arguments | 2 | 44 | 4 |
| `cd2145c` | 2026-10-20 | fix: normalize quoted MSYS paths for native Node | 1 | 10 | 3 |
| `f3837a7` | 2026-10-20 | fix: bind keep evidence to candidate provenance | 5 | 641 | 9 |
| `fce3ca9` | 2026-10-20 | fix: collect bounded metrics before display truncation | 5 | 337 | 38 |
| `1a48403` | 2026-10-20 | Verify kept Git outcomes before publishing experiment results | 6 | 863 | 229 |
| `f8aef50` | 2026-10-20 | ci: validate stacked pull requests and their exact base | 1 | 24 | 1 |
| `f5fe00c` | 2026-10-20 | fix: retain recorded keeps when post-log hooks fail | 3 | 140 | 11 |
| `94e7970` | 2026-10-21 | fix: validate complete benchmark invocations before keeping evidence | 5 | 420 | 37 |
| `988b9c8` | 2026-10-22 | fix: persist experiment initialization before publishing state | 4 | 195 | 27 |
| `5235ded` | 2026-10-22 | test: isolate experiment fixtures from global Git identity | 1 | 2 | 0 |
| `07bd903` | 2026-10-22 | fix: retain config-only logs during session recovery | 3 | 156 | 1 |
| `fd93ee7` | 2026-10-23 | fix: revoke superseded experiment evidence | 3 | 276 | 32 |
| `993f4c2` | 2026-10-23 | fix: keep log cleanup bound to its accepted run | 3 | 66 | 5 |
| `8221f4d` | 2026-10-23 | feat: add repeated benchmark trials and evidence reports | 6 | 672 | 1 |
| `4b7ea37` | 2026-10-23 | fix: bind kept primary metrics to observed run evidence | 3 | 87 | 1 |
| `73c4a41` | 2026-10-24 | fix: pause after incomplete experiment rollback | 3 | 103 | 4 |
| `31d1203` | 2026-10-25 | fix: bound hook output without splitting UTF-8 | 3 | 90 | 41 |
| `b9fbf57` | 2026-10-25 | fix: preserve benchmark precision in compaction summaries | 3 | 30 | 3 |
| `a88f2d0` | 2026-10-26 | fix: contain hook stdin delivery errors without crashing the host | 3 | 107 | 4 |
| `4acc539` | 2026-10-26 | test: account for Node 24.21 spawn-failure timer retention | 1 | 3 | 0 |
| `e614e18` | 2026-10-26 | fix: cancel compaction when persisted sources cannot be read | 5 | 220 | 15 |
| `1578265` | 2026-10-27 | fix: preserve own secondary metric names during recovery and rendering | 4 | 82 | 15 |
| `cac0874` | 2026-10-27 | fix: validate experiment timeouts before launching work | 3 | 98 | 4 |
| `5a654d0` | 2026-10-28 | fix: await and contain benchmark output persistence | 3 | 113 | 9 |
| `5a59f45` | 2026-10-28 | fix: isolate benchmark progress observer failures | 4 | 115 | 10 |
| `8bfd69e` | 2026-10-28 | fix: bound benchmark timeout and abort cleanup | 3 | 257 | 47 |
| `c9fbdff` | 2026-10-29 | fix: bound output failure cleanup with cancellation handling | 3 | 322 | 48 |
| `8694d3c` | 2026-10-29 | fix: respect shared benchmark output backpressure | 3 | 60 | 4 |
| `7f33420` | 2026-10-29 | fix: decode benchmark display pipes independently | 3 | 59 | 5 |
| `29a33bc` | 2026-10-29 | fix: own pending dashboard listener lifecycle | 3 | 218 | 32 |
| `80b1876` | 2026-10-29 | test: drain hook fixture input before steering | 1 | 5 | 3 |
| `9bb9e37` | 2026-10-29 | test: retain benchmark result diagnostics in hook recovery | 1 | 1 | 1 |
| **34 commits** | | | | **6,759** | **1,084** |

Commits after `1ef2e6e` are in `git log` and are not counted in the line figures on this page.
They restored the upstream attribution, fixed a Windows-only compaction case, made the unit tests
portable to Windows and added a Windows CI job, removed byte order marks, added the scripted
evaluation in `bench/` with `tests/bench-candidates.test.mjs` (later extended with an upstream
`00062fb` loop and a naive loop with correctness checks), moved detailed behavior into
`docs/REFERENCE.md`, and rewrote the README.

New modules with no upstream counterpart, at `1ef2e6e`:

- `extensions/weasley-autoresearch/provenance.ts`: binds kept results to the candidate commit
  and run evidence.
- `extensions/weasley-autoresearch/keep.ts`: verifies the Git outcome before a keep is
  published.
- `extensions/weasley-autoresearch/metrics.ts`: bounded metric collection with own-property
  metric names.
- `extensions/weasley-autoresearch/benchmark-command.ts`: validation of complete benchmark
  invocations.
- `bin/repeat-benchmark.mjs` (`weasley-benchmark`): serial repeated trials, warmups, median and
  MAD statistics, optional per-trial JSON evidence.
- 23 new `tests/*.test.mjs` files and `tests/fixtures/progress-observer.mjs`. With
  `tests/bench-candidates.test.mjs`, added later, there are 24 new test files.
- `CODE_OF_CONDUCT.md`, `CONTRIBUTING.md`, `SECURITY.md`, `NOTICE` and the hero image.

Keep gates in `log_experiment`: at the import base, upstream already refused a keep after
`.auto/checks.sh` failed. This fork added the other refusals: no successful run in the current
working directory, or a failed or timed-out latest benchmark (`6fe4bb4`); a primary metric that
differs from the value the run parsed (`4b7ea37`); and a candidate that changed between
measuring and keeping (`f3837a7`). `weasley-benchmark`, which fails a series on a failed trial
or a missing or duplicate primary metric, was added in `8221f4d`.

The bench measures part of this difference. It runs upstream's extension at `00062fb` and this
fork's on the same scripted candidates, with the same scripted agent and benchmark command. Of
the 3 keep attempts this fork refused, upstream refused 1 (failed correctness checks) and
committed 2 (a timed-out trial and a duplicate primary metric), as
[`bench/RESULTS.md`](../bench/RESULTS.md#decisions-side-by-side-run-1) shows. The sequence does
not reach the metric-mismatch, candidate-digest or same-directory gates.

## What remains upstream code

Per-file results from the same run at `1ef2e6e` (fork lines matching upstream / fork lines).
Some of these files changed after `1ef2e6e`; the figures were not measured again.

- `assets/template.html` (dashboard): 1,448 / 1,449. The same as upstream except for the
  rename and one trailing blank line added at import (the byte order mark added at import is
  removed).
- `extensions/weasley-autoresearch/shortcuts.ts`: 95 / 96, unchanged apart from the rename and
  one trailing blank line added at import.
- `extensions/weasley-autoresearch/index.ts`: 2,576 / 3,549 (72.6%). Most of the file is
  upstream code (experiment tools, widget and dashboard, auto-resume, export). The fork's
  changes concentrate in `run_experiment` and `log_experiment`: output handling, timeouts and
  cancellation, keep verification and provenance.
- `compaction.ts` 242 / 291, `jsonl.ts` 175 / 191, `paths.ts` 83 / 95, `hooks.ts` 139 / 184.
- `skills/`: `autoresearch-hooks` (skill and all example hooks) and
  `autoresearch-finalize/SKILL.md` are identical to upstream; `finalize.sh` is 445 / 458 and
  `autoresearch-create/SKILL.md` 160 / 185.
- Tests: `tests/finalize_test.sh` 1,107 / 1,153, and the upstream unit tests `activation`,
  `auto-resume-guards`, `compaction`, `jsonl-helpers`, `log-params-schema`, `paths` and
  `shortcuts`, which keep every upstream line except one in `jsonl-helpers`.
- `CHANGELOG.md` entries 1.0.0 to 1.6.2 are upstream's release history, marked as such.
- About 89 of the 528 README lines at `1ef2e6e`. The README was rewritten after that, in
  `fcd9952`.

These portions remain under the MIT License of pi-autoresearch (see
[`NOTICE`](../NOTICE)). Changes and new files of this fork are licensed under the Apache License
2.0.
