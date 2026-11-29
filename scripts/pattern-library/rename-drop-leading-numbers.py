#!/usr/bin/env python3
"""
Drop leading shop SKU prefixes (e.g. 112_cute_deer -> cute_deer) under a category folder.
Uses canonical purchase titles + folder context; hash-stable word suffix only when needed.
"""
from __future__ import annotations

import argparse
import csv
import hashlib
import re
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path

LEADING_SKU = re.compile(r"^\d+[a-z]?_(.+)$", re.I)

GENERIC = re.compile(
    r"^(cat|bee|bird|bunny|butterfly|fox|owl|deer|dog|reindeer|hummingbird|unicorn|"
    r"rabbit|moth|dragon|chicken|mouse|squirrel|hedgehog|penguin|dove|swan|"
    r"dragonfly|ladybug|beetle|spider|fish|whale|dolphin|elephant|lion|tiger|bear|"
    r"wolf|horse|sheep|goat|pig|cow|rooster|duck|goose|turkey|parrot|peacock|"
    r"flamingo|panda|koala|sloth|raccoon|skunk|badger|otter|seal|walrus|"
    r"peter_rabbit)(_pattern|_embroidery)?$",
    re.I,
)

SKIP_FOLDERS = {
    "whole shop",
    "downloads",
    "unknown-shop",
    "andstitches",
    "extracted",
    "wholeshop",
    "print&stitch",
    "others",
    "whole_shop",
    "from-embroidery-folder",
    "_unprocessed",
    "my drive",
    "etsy purchases",
}

MANUAL_STEM: dict[str, str] = {
    "1_bee": "floral_bee_filled_color",
    "2_bee": "botanical_bee_terracotta_green",
    "3_bee": "botanical_bee_line_art_tracing",
    "4_bee": "botanical_bee_line_art_variant",
}

# Stable, human-readable collision suffixes (no digits)
SUFFIX_WORDS = [
    "meadow",
    "willow",
    "heather",
    "bramble",
    "clover",
    "thistle",
    "holly",
    "ivy",
    "fern",
    "moss",
    "amber",
    "sage",
    "rust",
    "plum",
    "indigo",
    "coral",
    "mauve",
    "linen",
    "cedar",
    "birch",
    "maple",
    "spruce",
    "dawn",
    "dusk",
    "twilight",
    "sunrise",
    "harvest",
    "spring",
    "summer",
    "autumn",
    "winter",
    "garden",
    "orchard",
    "forest",
    "brook",
    "pond",
    "coast",
    "valley",
    "ridge",
    "cottage",
    "pantry",
    "kitchen",
    "parlor",
    "attic",
    "porch",
    "wreath",
    "garland",
    "ribbon",
    "lace",
    "stitch",
    "thread",
    "hoop",
    "patch",
    "motif",
    "scroll",
    "vine",
    "bloom",
    "petal",
    "stem",
    "leaf",
    "acorn",
    "pinecone",
    "snowdrop",
    "daisy",
    "poppy",
    "violet",
    "marigold",
    "sunflower",
    "lavender",
    "rosemary",
    "saffron",
    "ginger",
    "honey",
    "nectar",
    "pollen",
    "wing",
    "tail",
    "whisker",
    "paw",
    "snout",
    "antler",
    "feather",
    "plume",
    "spot",
    "stripe",
    "speckle",
    "mottle",
    "patchwork",
    "quilt",
    "heirloom",
    "folk",
    "rustic",
    "vintage",
    "gentle",
    "merry",
    "cozy",
    "sweet",
    "bold",
    "soft",
    "tiny",
    "little",
    "dear",
    "golden",
    "silver",
    "copper",
    "pearl",
    "moonlit",
    "starlit",
    "cloud",
    "breeze",
    "mist",
    "frost",
    "ember",
    "glow",
    "spark",
    "gleam",
    "shimmer",
    "dream",
    "story",
    "tale",
    "verse",
    "song",
    "charm",
    "wonder",
    "bliss",
    "joy",
    "peace",
    "hope",
    "grace",
    "warmth",
    "comfort",
    "nest",
    "den",
    "burrow",
    "hive",
    "web",
    "shell",
    "coral_reef",
    "tidepool",
    "sandbar",
    "dune",
    "prairie",
    "savanna",
    "jungle",
    "canopy",
    "glade",
    "grove",
    "copse",
    "hedgerow",
    "fence",
    "gate",
    "path",
    "trail",
    "bridge",
    "mill",
    "barn",
    "stable",
    "fold",
    "herd",
    "flock",
    "flight",
    "perch",
    "roost",
    "nestle",
    "curl",
    "snooze",
    "play",
    "frisk",
    "leap",
    "bound",
    "trot",
    "waddle",
    "hop",
    "skitter",
    "flutter",
    "drift",
    "soar",
    "glide",
    "alight",
]


def to_snake(name: str) -> str:
    name = re.sub(r"\.pdf$", "", name, flags=re.I)
    name = re.sub(r"\s*\(\d+\)$", "", name)
    name = re.sub(r"([a-z])([A-Z])", r"\1_\2", name)
    name = re.sub(r"[^a-zA-Z0-9]+", "_", name)
    name = re.sub(r"_+", "_", name).strip("_").lower()
    return name


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def canon_title(canon: str) -> str:
    if not canon:
        return ""
    base = Path(canon.replace("\\", "/")).name
    base = re.sub(r"\.pdf$", "", base, flags=re.I)
    # "112. CUTE DEER", "01 Cat Moon", "130A-deer-skull"
    base = re.sub(r"^\d+[A-Za-z]?[\.\s]+", "", base)
    base = re.sub(r"^\d+[A-Za-z]?[-_]+", "", base)
    return to_snake(base)


def folder_tags(canon: str) -> list[str]:
    parts = [p.strip() for p in Path(canon.replace("\\", "/")).parts[:-1]]
    tags: list[str] = []
    for p in reversed(parts):
        if not p:
            continue
        if p.lower() in SKIP_FOLDERS:
            continue
        t = to_snake(p)
        if len(t) < 3 or t in tags:
            continue
        tags.append(t[:40])
    return tags


def hash_suffix(sha: str, used: set[str], base: str) -> str:
    start = int(sha[:8], 16) % len(SUFFIX_WORDS)
    for i in range(len(SUFFIX_WORDS)):
        word = SUFFIX_WORDS[(start + i) % len(SUFFIX_WORDS)]
        cand = f"{base}_{word}"
        if cand not in used:
            return cand
    raise RuntimeError(f"Could not allocate suffix for {base}")


def propose_base(stem: str, canon: str) -> str | None:
    if stem in MANUAL_STEM:
        return MANUAL_STEM[stem]
    m = LEADING_SKU.match(stem)
    if not m:
        return None
    rest = m.group(1)
    # Avoid turning "87_1" into "1" — not a shop SKU prefix
    if len(rest) < 3 or re.fullmatch(r"\d+", rest):
        return None
    ct = canon_title(canon)
    ct = re.sub(r"^\d+[a-z]?_", "", ct) if ct else ct
    if ct and not GENERIC.match(ct) and len(ct) >= len(rest):
        candidate = ct
    else:
        candidate = rest
    if GENERIC.match(candidate):
        for tag in folder_tags(canon):
            if tag in candidate or candidate.endswith(f"_{tag}"):
                continue
            enriched = f"{candidate}_{tag}"
            if not GENERIC.match(enriched):
                candidate = enriched
                break
    return candidate


def load_inventory_rows(project_root: Path, category: str) -> tuple[dict[str, dict], dict[str, dict]]:
    csv_path = project_root / "data" / "pattern-inventory.csv"
    by_hash: dict[str, dict] = {}
    by_rel: dict[str, dict] = {}
    prefix = f"{category}/"
    with csv_path.open(newline="", encoding="utf-8") as f:
        for row in csv.DictReader(f):
            rel = row.get("rel_path", "")
            if not rel.startswith(prefix):
                continue
            h = row.get("sha256") or ""
            if h:
                by_hash[h] = row
            by_rel[rel.replace("\\", "/")] = row
    return by_hash, by_rel


def main() -> None:
    parser = argparse.ArgumentParser(description="Drop leading SKU numbers from pattern filenames.")
    parser.add_argument("--folder", default="Animals", help="Category folder under library root")
    parser.add_argument("--root", default="", help="Library root (default: etsy purchases on Drive)")
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()

    project_root = Path(__file__).resolve().parents[2]
    root = Path(
        args.root
        or "/Users/cyndyp/Library/CloudStorage/GoogleDrive-capederson73@gmail.com/My Drive/etsy purchases"
    )
    cat_dir = root / args.folder
    if not cat_dir.is_dir():
        raise SystemExit(f"Missing folder: {cat_dir}")

    by_hash, by_rel = load_inventory_rows(project_root, args.folder)
    used = {p.stem.lower() for p in cat_dir.glob("*.pdf")}

    proposals: list[tuple[Path, str, str, str]] = []
    for pdf in sorted(cat_dir.glob("*.pdf")):
        stem = pdf.stem
        if stem in MANUAL_STEM or LEADING_SKU.match(stem):
            rel = f"{args.folder}/{pdf.name}".replace("\\", "/")
            row = by_rel.get(rel) or by_hash.get(sha256_file(pdf), {})
            canon = row.get("canonical_rel_path") or ""
            base = propose_base(stem, canon)
            if not base or base == stem:
                continue
            sha = row.get("sha256") or sha256_file(pdf)
            proposals.append((pdf, stem, base, sha))

    groups: dict[str, list[tuple[Path, str, str, str]]] = defaultdict(list)
    for item in proposals:
        groups[item[2]].append(item)

    final: list[tuple[Path, str, str]] = []
    for base, items in groups.items():
        if len(items) == 1:
            pdf, stem, _, sha = items[0]
            name = base
            if name.lower() in used and name != stem:
                row = by_rel.get(f"{args.folder}/{pdf.name}".replace("\\", "/"), {})
                canon = row.get("canonical_rel_path") or ""
                tagged = False
                for tag in folder_tags(canon):
                    cand = f"{base}_{tag}"
                    if cand.lower() not in used or cand == stem:
                        name = cand
                        tagged = True
                        break
                if not tagged and name.lower() in used and name != stem:
                    name = hash_suffix(sha, {s.lower() for s in used}, base)
            if name != stem:
                final.append((pdf, stem, name))
            continue

        for pdf, stem, _, sha in items:
            row = by_rel.get(f"{args.folder}/{pdf.name}".replace("\\", "/"), {})
            canon = row.get("canonical_rel_path") or ""
            name = base
            for tag in folder_tags(canon):
                cand = f"{base}_{tag}"
                if cand.lower() not in used or cand == stem:
                    name = cand
                    break
            if name.lower() in used and name != stem:
                name = hash_suffix(sha, {s.lower() for s in used}, base)
            if name != stem:
                final.append((pdf, stem, name))
                used.discard(stem.lower())
                used.add(name.lower())

    actions_path = root / "_catalog" / "actions.csv"
    if not args.dry_run:
        actions_path.parent.mkdir(parents=True, exist_ok=True)
        if not actions_path.exists() or actions_path.stat().st_size == 0:
            actions_path.write_text("timestamp,action,from,to,sha256\n", encoding="utf-8")

    renamed = 0
    for pdf, stem, new_stem in sorted(final, key=lambda x: x[1].lower()):
        dest = pdf.with_name(f"{new_stem}.pdf")
        if dest.exists() and dest != pdf:
            print(f"SKIP collision on disk: {stem} -> {new_stem}.pdf")
            continue
        print(f"{'[dry-run] ' if args.dry_run else ''}{stem}.pdf -> {new_stem}.pdf")
        if not args.dry_run:
            pdf.rename(dest)
            ts = datetime.now(timezone.utc).isoformat()
            with actions_path.open("a", encoding="utf-8") as af:
                af.write(f"{ts},rename-drop-sku,{pdf},{dest},\n")
            renamed += 1

    print(f"\n{'Would rename' if args.dry_run else 'Renamed'}: {renamed if not args.dry_run else len(final)}")


if __name__ == "__main__":
    main()
