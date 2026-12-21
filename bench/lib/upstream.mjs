// The upstream arm: pi-autoresearch at the commit this fork was imported from
// (MIT, Copyright (c) 2026 Tobi Lutke, David Cortés), loaded by the same
// headless host and driven by the same scripted agent as this fork.
//
// The upstream source is not vendored into this repository. By default it is
// fetched from GitHub with `git fetch --depth 1` of the pinned commit (network
// access, once per bench invocation); `--upstream-dir <dir>` uses a local
// checkout or `git archive` export instead. Either way every file must match
// the SHA-256 recorded below, so the arm always runs the same upstream code.
//
// Upstream imports `Type` from `@sinclair/typebox`, which this repository's
// pi host packages no longer install. The arm maps that one import to the
// `Type` that `@earendil-works/pi-ai` re-exports (TypeBox 1.x), which is where
// this fork imports it from. The bench host calls tools directly and never
// validates parameters against these schemas. All other imports resolve to
// this repository's installed pi host packages (upstream's own lockfile pins
// pi 0.74; the versions used are recorded in the results).
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, readFile, symlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
const repoNodeModules = fileURLToPath(new URL("../../node_modules/", import.meta.url));

export const UPSTREAM = {
  name: "pi-autoresearch",
  repository: "https://github.com/davebcn87/pi-autoresearch.git",
  commit: "00062fb9cc425e71d82e75445dc5b6ad31c32f0e",
  version: "1.6.2",
  license: "MIT",
  // SHA-256 of each file at the pinned commit, with LF line endings.
  files: {
    "extensions/pi-autoresearch/compaction.ts": "62221a3616041d397d819b5f79103279dbe0a3dae3615e77b8d374d0eafaf670",
    "extensions/pi-autoresearch/hooks.ts": "eaa1796aa8fefcb6a0ff23f19c239a977b9e80b2eee9c4f6171b684607634aad",
    "extensions/pi-autoresearch/index.ts": "993771a629035eea2dc3b9a876db79a77785f9d59b293ba43a0b8c3bf93b5113",
    "extensions/pi-autoresearch/jsonl.ts": "a1e3eed77a35c08bbd54270e3a36aee6eea5c5375c36aa6fdd0ef13a33898226",
    "extensions/pi-autoresearch/paths.ts": "57d0453bda5ee5ad67e2822642d5647f135c5f6479b2e1e125f3be6be9adc98b",
    "extensions/pi-autoresearch/shortcuts.ts": "13cc789b4d2ddc893b7ea19c148c2dc8585e243f5f5a375bf25876d73df3775a",
  },
};

const sha256 = (text) => createHash("sha256").update(text).digest("hex");

async function gitOutput(cwd, args) {
  const { stdout } = await execFileAsync("git", args, { cwd, maxBuffer: 16 * 1024 * 1024, encoding: "utf8" });
  return stdout;
}

async function readFromDirectory(dir) {
  const texts = {};
  for (const file of Object.keys(UPSTREAM.files)) texts[file] = await readFile(join(dir, file), "utf8");
  return texts;
}

async function fetchFromGitHub(dir) {
  await mkdir(dir, { recursive: true });
  await gitOutput(dir, ["init", "--quiet"]);
  try {
    await gitOutput(dir, ["fetch", "--quiet", "--depth", "1", UPSTREAM.repository, UPSTREAM.commit]);
  } catch (error) {
    throw new Error(`could not fetch ${UPSTREAM.name} ${UPSTREAM.commit.slice(0, 7)} from GitHub (${String(error.stderr ?? error.message).trim().split("\n")[0]}); ` +
      "pass --upstream-dir <dir> with a checkout or `git archive` export of that commit to run without network access");
  }
  const fetched = (await gitOutput(dir, ["rev-parse", "FETCH_HEAD"])).trim();
  if (fetched !== UPSTREAM.commit) throw new Error(`fetched ${fetched}, expected ${UPSTREAM.commit}`);
  const texts = {};
  for (const file of Object.keys(UPSTREAM.files)) texts[file] = await gitOutput(dir, ["show", `FETCH_HEAD:${file}`]);
  return texts;
}

// Writes the verified upstream extension into `${tempRoot}/upstream` and
// returns its default export (the extension factory) plus a record of how the
// source was obtained. Nothing in the record names a local path.
export async function loadUpstreamExtension(tempRoot, upstreamDir) {
  const texts = upstreamDir
    ? await readFromDirectory(upstreamDir)
    : await fetchFromGitHub(join(tempRoot, "upstream-git"));
  for (const [file, expected] of Object.entries(UPSTREAM.files)) {
    const actual = sha256(texts[file].replace(/\r\n/g, "\n"));
    if (actual !== expected) throw new Error(`${file} does not match ${UPSTREAM.name} ${UPSTREAM.commit.slice(0, 7)} (SHA-256 ${actual})`);
  }
  const root = join(tempRoot, "upstream");
  for (const [file, text] of Object.entries(texts)) {
    await mkdir(join(root, file, ".."), { recursive: true });
    await writeFile(join(root, file), text);
  }
  const modules = join(root, "node_modules");
  await mkdir(join(modules, "@sinclair", "typebox"), { recursive: true });
  await symlink(join(repoNodeModules, "@earendil-works"), join(modules, "@earendil-works"), "dir");
  await writeFile(join(modules, "@sinclair", "typebox", "package.json"),
    JSON.stringify({ name: "@sinclair/typebox", private: true, type: "module", exports: "./index.js" }) + "\n");
  await writeFile(join(modules, "@sinclair", "typebox", "index.js"), 'export { Type } from "@earendil-works/pi-ai";\n');
  const module = await import(pathToFileURL(join(root, "extensions", "pi-autoresearch", "index.ts")).href);
  const hostPackages = {};
  for (const name of ["pi-ai", "pi-coding-agent", "pi-tui"]) {
    hostPackages[`@earendil-works/${name}`] = JSON.parse(await readFile(join(repoNodeModules, "@earendil-works", name, "package.json"), "utf8")).version;
  }
  return {
    extension: module.default,
    record: {
      ...UPSTREAM,
      source: upstreamDir ? "--upstream-dir" : "git fetch of the pinned commit",
      hostPackages,
      typeboxImport: "@sinclair/typebox mapped to the Type export of @earendil-works/pi-ai",
    },
  };
}
