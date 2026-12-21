// Creates the scripted target project as a fresh Git repository under a
// temporary directory, and small process helpers shared by the loops.
import { execFile, spawn } from "node:child_process";
import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { candidateFile } from "./candidates.mjs";

const execFileAsync = promisify(execFile);
const templateDir = fileURLToPath(new URL("../target/", import.meta.url));

export async function git(cwd, args) {
  const { stdout } = await execFileAsync("git", args, { cwd, maxBuffer: 16 * 1024 * 1024 });
  return stdout.trim();
}

export async function writeCandidate(cwd, id) {
  await copyFile(candidateFile(id), join(cwd, "src", "primes.mjs"));
}

export async function blobOf(cwd, id) {
  return git(cwd, ["hash-object", fileURLToPath(candidateFile(id))]);
}

// A clean repository whose only commit holds the baseline implementation.
export async function createTargetRepo(cwd) {
  await mkdir(join(cwd, "src"), { recursive: true });
  await mkdir(join(cwd, "bench"), { recursive: true });
  await mkdir(join(cwd, "test"), { recursive: true });
  await copyFile(join(templateDir, "bench", "tuning.mjs"), join(cwd, "bench", "tuning.mjs"));
  await copyFile(join(templateDir, "test", "check.mjs"), join(cwd, "test", "check.mjs"));
  await writeFile(join(cwd, ".gitignore"), ".auto/\n");
  await writeFile(join(cwd, "package.json"), JSON.stringify({ name: "scripted-target", private: true, type: "module" }, null, 2) + "\n");
  await writeCandidate(cwd, "00-baseline");
  await git(cwd, ["init", "--quiet"]);
  for (const [key, value] of [
    ["user.name", "bench"],
    ["user.email", "bench@example.invalid"],
    ["commit.gpgsign", "false"],
    ["core.autocrlf", "false"],
    ["core.hooksPath", join(cwd, ".git", "no-hooks")],
  ]) await git(cwd, ["config", key, value]);
  await git(cwd, ["add", "-A"]);
  await git(cwd, ["commit", "--quiet", "-m", "baseline"]);
  return git(cwd, ["rev-parse", "HEAD"]);
}

export async function treeIsClean(cwd) {
  return (await git(cwd, ["status", "--porcelain"])) === "";
}

// Runs `node bench/tuning.mjs` once, like a naive loop would: it keeps the
// output even if the process fails or has to be killed.
export function runTuningOnce(cwd, timeoutSeconds) {
  return runNodeScriptOnce(cwd, "bench/tuning.mjs", timeoutSeconds);
}

// Runs the correctness suite once, as the naive loop with checks does. It
// passes only if the process exits 0 before the timeout.
export async function runChecksOnce(cwd, timeoutSeconds) {
  const run = await runNodeScriptOnce(cwd, "test/check.mjs", timeoutSeconds);
  return { passed: run.exitCode === 0 && !run.timedOut, exitCode: run.exitCode, timedOut: run.timedOut };
}

// One `node <script>` in its own process group, killed with the group at the
// timeout.
function runNodeScriptOnce(cwd, script, timeoutSeconds) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [script], {
      cwd, detached: process.platform !== "win32", stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let timedOut = false;
    child.stdout.setEncoding("utf8");
    child.stdout.on("data", (chunk) => { stdout += chunk; });
    child.stderr.resume();
    const timer = setTimeout(() => {
      timedOut = true;
      try { process.kill(-child.pid, "SIGKILL"); } catch { child.kill("SIGKILL"); }
    }, timeoutSeconds * 1000);
    child.on("close", (code, signal) => {
      clearTimeout(timer);
      resolve({ stdout, exitCode: code, signal, timedOut });
    });
  });
}

// First `METRIC runtime_ms=` line, as `grep -m1` or a single regex match would
// read it. Nonfinite or absent values give null.
export function firstRuntimeMetric(stdout) {
  const match = /^METRIC runtime_ms=(.*)$/m.exec(stdout);
  if (!match) return null;
  const value = Number(match[1].trim());
  return Number.isFinite(value) ? value : null;
}

export async function readJson(path) {
  return JSON.parse(await readFile(path, "utf8"));
}
