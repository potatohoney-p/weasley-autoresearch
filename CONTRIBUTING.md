# Contributing to Weasley AutoResearch

Contributions are welcome. Weasley AutoResearch runs commands, modifies working trees, and can
create commits and branches, so safety behavior must remain explicit and fail closed.

## Before opening a pull request

1. Start from a clean branch or worktree.
2. Keep the change focused and document user-visible behavior.
3. Add regression coverage for changes to activation, configuration, Git operations, hooks,
   compaction, or experiment logging.
4. Run `npm test`. It runs the unit and finalize suites and reports both results. On Windows,
   run it from Git Bash or WSL so the finalize suite has a POSIX shell.
5. Do not commit `.auto/` session data, credentials, generated experiment output, or unrelated
   dependency changes.
6. If you change dependencies, update both lockfiles. `pnpm-lock.yaml` is authoritative (CI runs
   `pnpm install --frozen-lockfile`); regenerate `package-lock.json` with
   `npm install --package-lock-only` so that `npm install` keeps working.

## Reporting a bug

Open an issue with the [bug report form](.github/ISSUE_TEMPLATE/bug_report.yml). It asks for the
command or tool call, the `.auto/` configuration, a minimal reproduction from a fresh Git
repository, and the Node.js, pi and operating system versions. Report a suspected vulnerability
as [`SECURITY.md`](SECURITY.md) describes, not in a public issue.

## Design expectations

- Preserve user work. Existing staged, tracked, or untracked changes must never be silently
  overwritten, cleaned, or committed.
- Treat benchmark and hook output as untrusted local data.
- Keep configuration validation strict; malformed or unknown settings should not silently select
  a different working directory or policy.
- Avoid hidden network calls and install-time execution.
- Keep dependencies and published files minimal.

By contributing, you agree that your contribution is licensed under the Apache License 2.0.
