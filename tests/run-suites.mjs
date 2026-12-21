// Runs every test suite, even when an earlier one fails, and exits non-zero
// if any suite failed. Chaining the suites with `&&` would skip the finalize
// suite, and hide its result, whenever a unit test fails.
//
// Each suite is the matching package.json script, run through the same shell
// npm would use (npm's `script-shell` setting if configured, else the default).
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const { scripts } = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
const suites = ["test:unit", "test:finalize"];
const shell = process.env.npm_config_script_shell || true;

const outcomes = [];
for (const suite of suites) {
  console.log(`\n> ${suite}: ${scripts[suite]}\n`);
  const run = spawnSync(scripts[suite], { cwd: root, shell, stdio: "inherit" });
  const outcome = run.error
    ? `failed to start (${run.error.message})`
    : run.status === 0 ? "passed" : `failed (${run.signal ?? `exit ${run.status}`})`;
  outcomes.push({ suite, ok: !run.error && run.status === 0, outcome });
}

console.log("\nTest suites:");
for (const { suite, outcome } of outcomes) console.log(`  ${suite}: ${outcome}`);
process.exitCode = outcomes.every(({ ok }) => ok) ? 0 : 1;
