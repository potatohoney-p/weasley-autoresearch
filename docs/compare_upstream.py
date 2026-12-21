"""Line-level comparison of this fork against an upstream pi-autoresearch tree.

Used for the numbers in docs/DIFFERENCES_FROM_UPSTREAM.md.

usage: python -I docs/compare_upstream.py <upstream_dir> <fork_dir>

Both directories are plain exports (for example from `git archive`), not
working trees. Reproduce the published table with:

    git clone https://github.com/davebcn87/pi-autoresearch.git upstream
    mkdir up fork
    git -C upstream archive 00062fb9cc425e71d82e75445dc5b6ad31c32f0e | tar -x -C up
    git archive 1ef2e6efc1e927d51ae0fa437602f794e688ea39 | tar -x -C fork
    python -I docs/compare_upstream.py up fork

Method:
- Upstream paths extensions/pi-autoresearch/ are mapped to
  extensions/weasley-autoresearch/.
- Text is normalized: strip a UTF-8 BOM, CRLF -> LF, strip trailing
  whitespace, and replace "pi-autoresearch" with "weasley-autoresearch" in
  the upstream text. Non-lockfile JSON is re-serialized with sorted keys so
  that formatting-only changes are not counted.
- For each file present on both sides, lines are matched with
  difflib.SequenceMatcher(autojunk=False) "equal" opcodes.
- A modified line counts as "not in upstream", so the fork-authored share is
  an upper bound on text written for the fork.
"""
import difflib
import json
import os
import sys
from collections import Counter

UP, FORK = sys.argv[1], sys.argv[2]
LOCKS = {"package-lock.json", "pnpm-lock.yaml"}
BIN_EXT = {".png", ".webp", ".jpg", ".gif", ".ico"}


def walk(root):
    out = {}
    for d, _, files in os.walk(root):
        for f in files:
            p = os.path.relpath(os.path.join(d, f), root).replace("\\", "/")
            out[p] = os.path.join(d, f)
    return out


def norm_text(path, data, upstream):
    t = data.decode("utf-8", errors="replace")
    if t.startswith("\ufeff"):
        t = t[1:]
    t = t.replace("\r\n", "\n")
    if upstream:
        t = t.replace("pi-autoresearch", "weasley-autoresearch")
    if path.endswith(".json") and not path.endswith("-lock.json"):
        try:
            t = json.dumps(json.loads(t), indent=2, sort_keys=True, ensure_ascii=False)
        except ValueError:
            pass
    return [ln.rstrip() for ln in t.split("\n")]


def area(p):
    if p in LOCKS:
        return "lockfiles"
    if p.startswith(("extensions/", "bin/")):
        return "runtime source (extensions/, bin/)"
    if p.startswith("tests/"):
        return "tests"
    if p.startswith("skills/"):
        return "skills"
    if p.startswith("assets/"):
        return "assets (dashboard template)"
    if p.startswith(".github/"):
        return "CI workflows"
    return "docs and metadata"


up = {p.replace("extensions/pi-autoresearch/", "extensions/weasley-autoresearch/"): f
      for p, f in walk(UP).items()}
fork = walk(FORK)

rows = []
for p in sorted(set(up) | set(fork)):
    ext = os.path.splitext(p)[1].lower()
    a = open(up[p], "rb").read() if p in up else None
    b = open(fork[p], "rb").read() if p in fork else None
    if ext in BIN_EXT:
        status = "binary-identical" if a == b else ("binary" if a and b else
                                                     ("new" if b else "removed"))
        rows.append((p, status, 0, 0, 0, 1.0 if a == b else 0.0))
        continue
    la = norm_text(p, a, True) if a is not None else []
    lb = norm_text(p, b, False) if b is not None else []
    if a is None:
        rows.append((p, "new", 0, len(lb), 0, 0.0))
        continue
    if b is None:
        rows.append((p, "removed", len(la), 0, 0, 0.0))
        continue
    sm = difflib.SequenceMatcher(None, la, lb, autojunk=False)
    matched = sum(i2 - i1 for tag, i1, i2, _, _ in sm.get_opcodes() if tag == "equal")
    ratio = sm.ratio()
    status = ("identical" if la == lb else "near-identical" if ratio >= 0.95
              else "modified" if ratio >= 0.5 else "heavily rewritten")
    rows.append((p, status, len(la), len(lb), matched, ratio))

print("| file | status | upstream lines | fork lines | fork lines matching upstream | ratio |")
print("|---|---|---|---|---|---|")
for p, s, ul, fl, m, r in rows:
    print(f"| {p} | {s} | {ul} | {fl} | {m} | {r:.3f} |")
print()
print("status counts:", dict(Counter(r[1] for r in rows)))
print()

areas = {}
for p, _, _, fl, m, _ in rows:
    t = areas.setdefault(area(p), [0, 0])
    t[0] += fl
    t[1] += m
print("| area | fork lines | matching upstream | share upstream | new or changed |")
print("|---|---|---|---|---|")
total = [0, 0]
for name in sorted(areas, key=lambda n: (n == "lockfiles", n)):
    fl, m = areas[name]
    if name != "lockfiles":
        total[0] += fl
        total[1] += m
    print(f"| {name} | {fl} | {m} | {100 * m / max(fl, 1):.1f}% | {fl - m} ({100 * (fl - m) / max(fl, 1):.1f}%) |")
fl, m = total
print(f"| total excluding lockfiles | {fl} | {m} | {100 * m / max(fl, 1):.1f}% | {fl - m} ({100 * (fl - m) / max(fl, 1):.1f}%) |")
