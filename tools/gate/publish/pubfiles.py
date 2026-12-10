# Choose which files of the built review page to publish (review aid, not product code).
# Every non-font file is kept. A font subset file is kept only if its unicode-range covers
# at least one character that appears in the project's on-screen text (a superset of it:
# all code outside comments, plus the scenario beats that some screen refers to).
#
# usage: python pubfiles.py <repo-root> [--apply]
#   --apply  move the unused font files out of dist-gate/assets into unused-fonts/ next to this script
#            (so that the page can be checked exactly as it will be published)
# output:  publish.json next to this script (list of {as, path}); both are ignored by git
import glob
import io
import json
import os
import re
import shutil
import sys

root = sys.argv[1].rstrip("/")
apply = "--apply" in sys.argv[2:]
dist = root + "/apps/web/dist-gate"
here = os.path.dirname(os.path.abspath(__file__)).replace(os.sep, "/")
unused_dir = here + "/unused-fonts"  # outside the repository
out_json = here + "/publish.json"
NL = chr(10)

sources = []
for pat in (
    "packages/scenario/src/**/*.ts",
    "packages/stage/src/**/*.ts",
    "packages/art-a/src/**/*.ts",
    "packages/art-b/src/**/*.ts",
    "packages/art-c/src/**/*.ts",
    "packages/art-a/src/**/*.tsx",
    "packages/art-b/src/**/*.tsx",
    "packages/art-c/src/**/*.tsx",
    "apps/web/src/**/*.ts",
    "apps/web/src/**/*.tsx",
    "apps/web/src/**/*.css",
    "apps/web/gate.html",
):
    sources += glob.glob(root + "/" + pat, recursive=True)


def strip_comments(text):
    # Drop block comments, and line comments that start a line or follow whitespace or
    # punctuation. Strings and JSX text stay. (A "//" inside a string is rare here; it would
    # only cut the rest of that line.)
    text = re.sub(r"/[*].*?[*]/", " ", text, flags=re.S)
    lines = []
    for line in text.split(NL):
        lines.append(re.sub(r"(^|[\s;{}(),])//.*$", " ", line))
    return NL.join(lines)


def is_beats(path):
    return path.replace(os.sep, "/").endswith("beats.generated.ts")


chars = set()
beat_ids = set()
texts = {}
for p in sources:
    t = io.open(p, encoding="utf-8").read()
    texts[p] = t
    if is_beats(p):
        continue
    t = strip_comments(t)
    chars.update(t)
    beat_ids.update(re.findall(r"B[0-9][0-9]", t))

# the scenario: every beat (screens pick beats by index as well as by id, so take them all)
for p, t in texts.items():
    if is_beats(p):
        chars.update(t)

chars.update(chr(c) for c in range(0x20, 0x7F))
need = {ord(c) for c in chars}


def parse_ranges(text):
    out = []
    for part in text.split(","):
        part = part.strip()
        if not part.upper().startswith("U+"):
            continue
        body = part[2:]
        if "?" in body:
            lo = int(body.replace("?", "0"), 16)
            hi = int(body.replace("?", "F"), 16)
        elif "-" in body:
            a, b = body.split("-", 1)
            lo, hi = int(a, 16), int(b, 16)
        else:
            lo = hi = int(body, 16)
        out.append((lo, hi))
    return out


font_ranges = {}  # basename -> list of ranges (None = no unicode-range: always needed)
for css in glob.glob(dist + "/assets/*.css"):
    s = io.open(css, encoding="utf-8").read()
    for face in re.findall(r"@font-face\{[^}]*\}", s):
        urls = re.findall(r"url\(([^)]+)\)", face)
        m = re.search(r"unicode-range:([^;}]+)", face)
        rng = parse_ranges(m.group(1)) if m else None
        for u in urls:
            u = u.strip("\"'")
            if u.startswith("data:"):
                continue
            base = u.split("/")[-1]
            if rng is None:
                font_ranges[base] = None
            elif font_ranges.get(base, []) is not None:
                font_ranges.setdefault(base, []).extend(rng)


def wanted(base):
    if base not in font_ranges:
        return True  # not referenced by a font-face rule we understood: keep to be safe
    rng = font_ranges[base]
    if rng is None:
        return True
    return any(lo <= c <= hi for c in need for (lo, hi) in rng)


keep, drop = [], []
for dirpath, _dirs, files in os.walk(dist):
    for f in files:
        full = (dirpath + "/" + f).replace(os.sep, "/")
        rel = full[len(dist) + 1 :]
        if f.endswith(".woff2") and not wanted(f):
            drop.append((rel, full))
        else:
            keep.append((rel, full))

keep.sort(key=lambda x: (x[0] != "index.html", x[0].endswith(".woff2"), x[0]))
total = sum(os.path.getsize(p) for _r, p in keep)
print("source files read:", len(sources), " distinct characters:", len(need))
print("beats referenced by screens:", " ".join(sorted(beat_ids)))
print("font files referenced by CSS:", len(font_ranges))
print(
    "keep:", len(keep), "files,", round(total / 1048576, 2), "MB",
    " fonts kept:", sum(1 for r, _p in keep if r.endswith(".woff2")),
)
print("drop:", len(drop), "font files (no character of the on-screen text is in them)")
biggest = max(keep, key=lambda x: os.path.getsize(x[1]))
print("largest:", biggest[0], round(os.path.getsize(biggest[1]) / 1048576, 2), "MB")

if apply:
    os.makedirs(unused_dir, exist_ok=True)
    for rel, full in drop:
        shutil.move(full, unused_dir + "/" + os.path.basename(rel))
    print("moved", len(drop), "unused font files to", unused_dir)

out = [{"as": rel, "path": full} for rel, full in keep]
io.open(out_json, "w", encoding="utf-8", newline=NL).write(
    json.dumps(out, ensure_ascii=False, indent=0)
)
print("wrote", out_json)
