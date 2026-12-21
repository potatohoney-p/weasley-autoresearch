// Run metadata: date, commit, dirty flag and environment. Nothing here records
// paths, user names or environment variables.
import { execFileSync } from "node:child_process";
import os from "node:os";
import { fileURLToPath } from "node:url";

const repoRoot = fileURLToPath(new URL("../../", import.meta.url));
const OUTPUTS = ["bench/RESULTS.md", "bench/results/"];

function run(command, args, { trim = true } = {}) {
  try {
    const output = execFileSync(command, args, { cwd: repoRoot, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
    return trim ? output.trim() : output;
  } catch { return null; }
}

export function collectMetadata() {
  const status = run("git", ["status", "--porcelain=v1", "-z", "--untracked-files=all"], { trim: false });
  // Entries are "XY path"; the files this command regenerates do not count.
  const changes = status === null ? null : status.split("\0").filter(Boolean)
    .filter((entry) => /^[ MADRCU?!]{2} /.test(entry))
    .map((entry) => entry.slice(3))
    .filter((file) => !OUTPUTS.some((output) => file === output || file.startsWith(output)));
  const osName = process.platform === "darwin"
    ? `macOS ${run("sw_vers", ["-productVersion"]) ?? os.release()}`
    : `${os.type()} ${os.release()}`;
  return {
    date: new Date().toISOString(),
    commit: run("git", ["rev-parse", "HEAD"]),
    dirty: changes === null ? null : changes.length > 0,
    dirtyFiles: changes ?? [],
    environment: {
      os: osName,
      arch: process.arch,
      cpu: os.cpus()[0]?.model ?? "unknown",
      logicalCpus: os.cpus().length,
      node: process.version,
      git: run("git", ["--version"])?.replace(/^git version /, "") ?? null,
      loadAverage1mAtStart: Number(os.loadavg()[0].toFixed(2)),
    },
  };
}
