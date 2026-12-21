// Run metadata: date, commit, dirty flag and environment. Nothing here records
// paths, user names or environment variables.
import { execFileSync } from "node:child_process";
import os from "node:os";
import { fileURLToPath } from "node:url";

const repoRoot = fileURLToPath(new URL("../../", import.meta.url));
const OUTPUTS = ["bench/RESULTS.md", "bench/results/"];

function run(command, args, { trim = true, cwd = repoRoot } = {}) {
  try {
    const output = execFileSync(command, args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
    return trim ? output.trim() : output;
  } catch { return null; }
}

// Every path in `git status --porcelain=v1 -z` output. Entries are "XY PATH".
// A rename or copy (R or C in XY) is followed by one more field, the original
// path, which has no XY prefix; it counts too, because the change removed it.
// A field without the "XY " shape is kept whole, so output this parser does
// not expect marks the run dirty instead of hiding a change.
export function changedPaths(porcelain) {
  const fields = porcelain.split("\0");
  const paths = [];
  for (let index = 0; index < fields.length; index++) {
    const entry = fields[index];
    if (entry === "") continue;
    if (entry.length < 4 || entry[2] !== " ") {
      paths.push(entry);
      continue;
    }
    paths.push(entry.slice(3));
    if (/[RC]/.test(entry.slice(0, 2))) paths.push(fields[++index] || entry);
  }
  return paths;
}

// Changed paths other than the files this command regenerates.
export function localChanges(porcelain) {
  return changedPaths(porcelain)
    .filter((file) => !OUTPUTS.some((output) => file === output || file.startsWith(output)));
}

// `cwd` is the repository to describe; tests point it at a scratch repository.
export function collectMetadata({ cwd = repoRoot } = {}) {
  const status = run("git", ["status", "--porcelain=v1", "-z", "--untracked-files=all"], { trim: false, cwd });
  const changes = status === null ? null : localChanges(status);
  const osName = process.platform === "darwin"
    ? `macOS ${run("sw_vers", ["-productVersion"]) ?? os.release()}`
    : `${os.type()} ${os.release()}`;
  return {
    date: new Date().toISOString(),
    commit: run("git", ["rev-parse", "HEAD"], { cwd }),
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
