# Changelog

All notable changes to this project will be documented in this file.

## [Unreleased]

Changes merged after release 1.6.3. None of them is in an npm release yet.
`docs/DIFFERENCES_FROM_UPSTREAM.md` lists the individual commits.

### Added

- `weasley-benchmark` (`bin/repeat-benchmark.mjs`): runs a local command serially with
  warmups and repeated trials, reports the median of each metric, writes optional per-trial JSON
  reports, and emits no aggregate for a failed or incomplete series.
- Candidate provenance: a kept result is bound to a digest of HEAD and the working-tree candidate
  taken before the benchmark; a change between measuring and keeping disqualifies the run.
- `npm run bench`: a scripted evaluation that drives the extension through scripted candidates
  and compares it with upstream pi-autoresearch at the import commit `00062fb` (same host,
  scripted agent and benchmark command), a naive keep-if-lower loop, and the naive loop with
  correctness checks (`bench/`, not part of the npm package). The upstream source is fetched
  from GitHub at that commit and checked against pinned SHA-256 values, or read from
  `--upstream-dir`.

### Fixed

- A keep now requires valid evidence: a fresh, passing run in the same working directory, a
  complete literal benchmark invocation, and the primary metric that run parsed. Newer runs,
  restarts and configuration changes revoke older evidence.
- Experiment initialization is written to the log before it is published, and config-only logs
  survive session recovery.
- An incomplete rollback pauses the session; a recorded keep survives a failing post-log hook.
- Benchmark runs validate timeouts before launching, bound timeout and abort cleanup, await
  output persistence with backpressure, decode stdout and stderr independently, collect metrics
  before display truncation, and contain progress-observer failures.
- Hook output is bounded without splitting UTF-8 characters, and hook stdin delivery errors no
  longer crash the host.
- Compaction is cancelled when persisted sources cannot be read, and compaction summaries keep
  benchmark precision.
- Concurrent dashboard exports share one server while it starts, and `off`, `clear` and session
  shutdown cancel pending exports. Finalize passes paths portably on Windows/MSYS.
- Kept experiments are published only after a verified Git outcome and successful log append.
  Git errors no longer become successful kept results; uncertain commit or persistence outcomes
  pause the session for explicit reconciliation without retrying or rolling back user work.
- Concurrent log calls and session mutations are rejected while logging is pending, and error
  results render safely without assuming a successful experiment exists.
- Preserve secondary metric names such as `__proto__` during JSONL recovery and use only
  own metric values for dashboard and log-result baselines, avoiding inherited values and NaN deltas.
- On Windows, compaction now fails closed when a source path has a non-directory ancestor.
  Windows reports ENOENT where POSIX reports ENOTDIR, so the broken source was treated as an
  absent optional file (empty history, or a fallback to stale legacy files).

### Changed

- Restored attribution for pi-autoresearch, which this fork is based on: the upstream MIT
  license text is in `LICENSES/MIT-pi-autoresearch.txt` and is included in the npm package,
  `NOTICE` and the README name the upstream project and import commit, the package license is
  `Apache-2.0 AND MIT`, and the upstream authors are listed as contributors. Release 1.6.3 and
  the repository before this change omitted the upstream MIT notice.
- Added `docs/DIFFERENCES_FROM_UPSTREAM.md` and the script used for its comparison.
- `npm test` runs both the unit and finalize suites even when one fails and reports each result.
- CI also runs the unit suite on Windows. Unit tests that assumed POSIX behavior were made
  portable or are skipped on Windows with a stated reason.
- `SECURITY.md` and the README no longer point only to GitHub private vulnerability reporting,
  which was not enabled for this repository; they describe a fallback that works without it.
- Removed UTF-8 byte order marks from 11 tracked files.
- The README now leads with the origin, a source-checkout demo, the bench results and the
  limitations; detailed behavior moved to `docs/REFERENCE.md`. It no longer suggests that the
  npm release ships `weasley-benchmark`.
- `package.json` names the fork's maintainer as author instead of "Weasley Contributors".
- Added a bug report issue form that asks for the command or tool call, the `.auto/`
  configuration, a minimal reproduction, and the Node.js, pi and operating system versions.
  Blank issues stay enabled, because the security contact route in `SECURITY.md` uses one.

## [1.6.3] - 2026-08-02

First release of this fork, based on pi-autoresearch at upstream commit `00062fb`
(2026-07-15: release 1.6.2 plus one fix). This release did not include the upstream MIT
license notice; see [Unreleased].

### Added

- Added a fail-closed clean-worktree activation guard so existing staged, tracked, or untracked
  user changes cannot be swept into later experiment Git operations.
- Added Apache-2.0 licensing, project notices, community contribution and security guidance, and
  original Weasley AutoResearch hero artwork.

### Changed

- Configuration parsing now rejects malformed JSON, unknown fields, invalid iteration limits, and
  invalid working-directory values instead of silently falling back to defaults.
- Updated the Pi development dependencies, optional peer metadata, minimum Node.js version, locked
  dependency overrides, and test scripts, including the finalize integration suite.
- Normalized compaction paths across operating systems and expanded activation/finalization safety
  coverage.

### Fixed

- Dashboard exports now advertise the replacement hero image with the correct PNG media type.

## Upstream history (pi-autoresearch 1.0.0 to 1.6.2)

The entries below are the release history of
[pi-autoresearch](https://github.com/davebcn87/pi-autoresearch) by Tobi Lutke and David Cortés,
copied from its `CHANGELOG.md` at commit `00062fb`. They describe releases of the npm package
`pi-autoresearch`, not of `weasley-autoresearch`, and keep the upstream package name.

## [1.6.2] - 2026-07-09 (pi-autoresearch)

### Changed

- Raised the autoresearch auto-resume ceiling from 20 to 200 turns, while adding a stuck-loop override that stops auto-resume after more than 20 consecutive `discard` or `crash` results in the current segment.

## [1.6.1] - 2026-07-02 (pi-autoresearch)

### Fixed

- Redirected `workingDir` logs no longer auto-activate autoresearch in unrelated pi sessions.
- `/autoresearch off` now persists across `/tree`, compaction, and reloads: a manual off is recorded as a session activation decision and is no longer overridden just because `log.jsonl` still exists.

## [1.6.0] - 2026-06-08 (pi-autoresearch)

### Changed

- Autoresearch now stores session files under the `.auto/` subfolder by default, with legacy file fallback for existing sessions.
- The dashboard widget is now always expanded — the full results table renders inline above the editor at all times. Removed the collapsed one-liner mode and the `Ctrl+Shift+T` expand/collapse toggle (and its `shortcuts.toggleDashboard` config key). Fullscreen (`Ctrl+Shift+F`) remains the only dashboard toggle.
- Migrated Pi package imports and dependencies from the `@mariozechner` npm scope to `@earendil-works`.

## [1.5.0] - 2026-06-04 (pi-autoresearch)

### Changed

- The `init_experiment`, `run_experiment`, and `log_experiment` tools are now revealed to the agent only while autoresearch mode is active, instead of being callable in every session. Outside autoresearch mode the tools are absent from the LLM's schema and system prompt, so the agent can no longer self-start a research loop — entry is via `/autoresearch` or resuming a session with an existing `autoresearch.jsonl`.

## [1.4.0] - 2026-05-06 (pi-autoresearch)

### Added

- Configurable dashboard keyboard shortcuts. Users can now override or disable the toggle and fullscreen shortcuts with a profile-aware `<agent-dir>/extensions/pi-autoresearch.json` config file, helping autoresearch coexist with other pi extensions that bind the same keys.
- Shortcut resolution tests covering defaults, overrides, disabled shortcuts, partial configs, malformed configs, and extension registration.

### Changed

- Dashboard hints and README documentation now reflect the effective shortcuts from config.

## [1.3.0] - 2026-04-29 (pi-autoresearch)

### Added

- Deterministic compaction summary. When pi compacts context, autoresearch now bypasses the LLM summarization and injects a lossless markdown summary built from persisted state (experiment rules, ideas backlog, and last 50 runs with ASI fields). This eliminates information loss across compaction boundaries.
- Recent-run deltas in the compaction summary use the full segment baseline, not just the first visible run in the window — percentages stay accurate even for long sessions.
- New test coverage for compaction summary assembly, empty state, re-init segments, 50-run cap, and hidden-baseline delta correctness.

### Fixed

- Post-turn auto-resume no longer tells the agent "don't re-read files" when no compaction happened. Split into two resume messages: a generic one for normal turns and a compaction-specific one that correctly references the summary.

## [1.2.0] - 2026-04-28 (pi-autoresearch)

### Changed

- Long-running loops now ride pi's auto-compaction instead of stopping. When pi summarizes older messages on context overflow, autoresearch detects the resulting idle and re-prompts the agent to re-read `autoresearch.md`, the tail of `autoresearch.jsonl`, `autoresearch.ideas.md`, and `git log` before continuing.

### Fixed

- Manual `/compact` mid-iteration no longer leaves the loop stuck. `session_compact` now schedules a fresh resume even when no `agent_end` fired for the interrupted turn (so no `pendingResumeMessage` was waiting to be rescheduled). Same fix covers split-turn auto-compactions.
- Compaction during agent setup (before the first `log_experiment`) now resumes. The post-turn gate still requires an experiment this turn to avoid resuming on plain chat replies, but the post-compaction gate is permissive — compaction itself is evidence the loop should continue.
- Rapid back-to-back compactions all resume. Dropped the 5-minute auto-resume cooldown that was sized for a different threat model (chat-only `agent_end` loops); the experiment-this-turn gate plus `MAX_AUTORESUME_TURNS = 20` already cover the looping cases the cooldown was guarding against.

### Removed

- Removed the next-iteration token-cost prediction and its `isContextExhausted` guard — pi's auto-compaction handles overflow, so autoresearch no longer needs to estimate or stop early.
- Removed the `iterationTokens` field from `ExperimentResult` and `autoresearch.jsonl`. Existing log files remain readable; the field is simply ignored. The `token-budget.sh` hook example, which relied on it, has been dropped.
- Removed the never-shipped `autoCompactResume` config option (it was opt-in for an earlier draft of this change).

## [1.1.1] - 2026-04-28 (pi-autoresearch)

### Added

- Published to the npm registry. Install with `pi install npm:pi-autoresearch`.
- Releases now publish automatically from GitHub Actions via npm trusted publisher (OIDC) with provenance attestation.

## [1.1.0] - 2026-04-24 (pi-autoresearch)

### Added

- Added optional `autoresearch.hooks/before.sh` and `autoresearch.hooks/after.sh` lifecycle hooks for prospective and retrospective iteration automation.
- Added the `autoresearch-hooks` skill plus example hook scripts for research fetching, learnings capture, notifications, anti-thrash, and idea rotation.

## [1.0.1] - 2026-04-22 (pi-autoresearch)

### Fixed

- Updated the default dashboard shortcuts to `Ctrl+Shift+T` (toggle) and `Ctrl+Shift+F` (fullscreen).
- Avoided the shortcut conflict with Pi's built-in `Ctrl+X` binding introduced in newer Pi releases.

## [1.0.0] - 2026-04-20 (pi-autoresearch)

### Added

- Initial stable release of `pi-autoresearch`.
