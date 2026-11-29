#!/usr/bin/env python3
"""
Full Etsy purchase audit vs Embroidery library.

Uses compare-etsy-purchases.py title matching, then assigns remaining hand-embroidery
lines to PDFs whose mtime falls on the same paid date (handles opaque Etsy download names).
"""
from __future__ import annotations

import importlib.util
import json
import os
import re
import sys
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path

HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location(
    "cmp", HERE / "compare-etsy-purchases.py"
)
cmp = importlib.util.module_from_spec(spec)
assert spec.loader
spec.loader.exec_module(cmp)

STRONG_SCORE = 0.55
MIN_DISTINCTIVE_TOKENS = 2  # overlap excluding very common pattern words

EXTRA_STOP = cmp.STOP | {
    "digital",
    "download",
    "hoop",
    "art",
    "beginner",
    "pdf",
    "embroidery",
    "pattern",
    "hand",
    "design",
    "modern",
    "easy",
    "guide",
    "stitch",
    "size",
    "sizes",
    "collection",
    "miniature",
    "bundle",
}


def distinctive_overlap(title: str, rel: str, fn: str) -> int:
    core = cmp.title_core(title)
    title_toks = {w for w in cmp.tokenize(core) if w not in EXTRA_STOP}
    file_toks = cmp.tokenize(f"{rel} {fn}")
    return len(title_toks & file_toks)


def is_strong_title_match(title: str, rel: str, fn: str, score: float) -> bool:
    if score < STRONG_SCORE:
        return False
    overlap = distinctive_overlap(title, rel, fn)
    if overlap >= MIN_DISTINCTIVE_TOKENS:
        return True
    core = cmp.title_core(title)
    if cmp.names_agree(cmp.to_snake(core), cmp.to_snake(fn)):
        return True
    return score >= 0.72 and overlap >= 1


def pdf_mtime_day(root: str, rel: str) -> str | None:
    full = os.path.join(root, rel.replace("/", os.sep))
    try:
        m = os.path.getmtime(full)
    except OSError:
        return None
    return datetime.fromtimestamp(m).strftime("%Y-%m-%d")


def index_pdfs_by_day(root: str, pdfs: list[tuple[str, str]]) -> dict[str, list[tuple[str, str]]]:
    by_day: dict[str, list[tuple[str, str]]] = defaultdict(list)
    for rel, fn in pdfs:
        day = pdf_mtime_day(root, rel)
        if day:
            by_day[day].append((rel, fn))
    return by_day


def looks_like_etsy_dump(fn: str) -> bool:
    low = fn.lower()
    return "etsy" in low or re.search(r"embroiderypattern", low) is not None


def main() -> int:
    purchases_path = (
        sys.argv[1]
        if len(sys.argv) > 1
        else os.path.expanduser("~/Downloads/purchases.json")
    )
    root = os.environ.get("PATTERN_LIBRARY_ROOT", cmp.DEFAULT_ROOT)
    catalog = os.path.join(root, "_catalog")
    os.makedirs(catalog, exist_ok=True)

    items = cmp.load_purchases(purchases_path)
    pdfs = cmp.walk_pdfs(root)
    display = cmp.load_manifest_names(root)
    index = cmp.build_pdf_index(pdfs, display)
    pdfs_by_day = index_pdfs_by_day(root, pdfs)

    excluded: list[dict] = []
    kept: list[dict] = []
    for it in items:
        title = it.get("Title") or ""
        desc = it.get("Description") or ""
        reason = cmp.exclude_reason(title, desc)
        row = {
            "title": title,
            "paid": it.get("Paid date") or "",
            "url": it.get("url") or "",
            "price": it.get("Price") or "",
        }
        if reason:
            row["exclude_reason"] = reason
            excluded.append(row)
        else:
            kept.append({**row, "description": desc})

    assigned_pdf: set[str] = set()
    results: list[dict] = []

    for it in kept:
        title = it["title"]
        desc = it.get("description") or ""
        paid = it["paid"]
        out = {k: it[k] for k in ("title", "paid", "url", "price")}

        if cmp.is_whole_shop(title, desc):
            out["status"] = "whole_shop_bundle"
            out["match_path"] = ""
            out["match_score"] = 0.0
            out["match_method"] = "whole_shop"
            results.append(out)
            continue

        match_path, score = cmp.best_pdf_match(title, index)
        fn = os.path.basename(match_path) if match_path else ""
        if match_path and is_strong_title_match(title, match_path, fn, score):
            out["status"] = "found_title"
            out["match_path"] = match_path
            out["match_score"] = round(score, 3)
            out["match_method"] = "title"
            assigned_pdf.add(match_path)
            results.append(out)
            continue

        out["status"] = "pending"
        out["match_path"] = match_path or ""
        out["match_score"] = round(score, 3) if match_path else 0.0
        out["match_method"] = ""
        out["_weak_title_guess"] = match_path or ""
        results.append(out)

    # Same-day download assignment for pending rows
    pending_by_day: dict[str, list[dict]] = defaultdict(list)
    for r in results:
        if r["status"] == "pending" and r["paid"]:
            pending_by_day[r["paid"]].append(r)

    for day, rows in pending_by_day.items():
        pool = [
            (rel, fn)
            for rel, fn in pdfs_by_day.get(day, [])
            if rel not in assigned_pdf
        ]
        # Prefer opaque Etsy filenames first when multiple purchases same day
        pool.sort(key=lambda x: (0 if looks_like_etsy_dump(x[1]) else 1, x[1].lower()))

        for r in rows:
            title = r["title"]
            best_rel = None
            best_fn = None
            best_overlap = -1
            for rel, fn in pool:
                if rel in assigned_pdf:
                    continue
                ov = distinctive_overlap(title, rel, fn)
                if ov > best_overlap:
                    best_overlap = ov
                    best_rel, best_fn = rel, fn
            if best_rel is None and len(pool) == 1 and len(rows) == 1:
                best_rel, best_fn = pool[0]
                best_overlap = distinctive_overlap(title, best_rel, best_fn)
            if best_rel is None and pool:
                # Same-day cart: assign in order if counts match and all look like dumps
                if len(pool) == len(rows) and all(looks_like_etsy_dump(fn) for _, fn in pool):
                    idx = rows.index(r)
                    if idx < len(pool):
                        best_rel, best_fn = pool[idx]
                        best_overlap = distinctive_overlap(title, best_rel, best_fn)

            if best_rel:
                r["status"] = "found_download_date"
                r["match_path"] = best_rel
                r["match_method"] = "download_date"
                r["match_score"] = r.get("match_score") or 0.0
                r["distinctive_overlap"] = best_overlap
                assigned_pdf.add(best_rel)
                pool = [(rel, fn) for rel, fn in pool if rel != best_rel]

    for r in results:
        if r["status"] != "pending":
            continue
        weak = r.pop("_weak_title_guess", "")
        r["status"] = "weak_title_only" if weak else "not_found"
        if weak and not r.get("match_path"):
            r["match_path"] = weak
        r["match_method"] = "weak_guess" if weak else "none"
        closest = cmp.closest_pdf_matches(r["title"], index, top_n=3)
        r["closest"] = [
            {"path": rel, "file": fn, "score": round(s, 3)} for rel, fn, s in closest
        ]

    for r in results:
        r.pop("_weak_title_guess", None)

    summary = {
        "total_purchases": len(items),
        "excluded": len(excluded),
        "hand_embroidery_lines": len(kept),
        "found_title": sum(1 for r in results if r["status"] == "found_title"),
        "found_download_date": sum(1 for r in results if r["status"] == "found_download_date"),
        "whole_shop_bundle": sum(1 for r in results if r["status"] == "whole_shop_bundle"),
        "weak_title_only": sum(1 for r in results if r["status"] == "weak_title_only"),
        "not_found": sum(1 for r in results if r["status"] == "not_found"),
    }
    summary["found_total"] = summary["found_title"] + summary["found_download_date"]
    summary["needs_review"] = summary["weak_title_only"] + summary["not_found"]

    by_reason: dict[str, int] = defaultdict(int)
    for e in excluded:
        by_reason[e["exclude_reason"]] += 1

    generated = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    out_json = os.path.join(catalog, "etsy-purchase-full-audit.json")
    with open(out_json, "w", encoding="utf-8") as f:
        json.dump(
            {
                "generatedAt": generated,
                "purchasesPath": purchases_path,
                "libraryRoot": root,
                "summary": summary,
                "excludedByReason": dict(
                    sorted(by_reason.items(), key=lambda x: -x[1])
                ),
                "rows": results,
            },
            f,
            indent=2,
        )

    md_path = os.path.join(catalog, "ETSY-PURCHASE-FULL-AUDIT.md")
    with open(md_path, "w", encoding="utf-8") as f:
        f.write("# Etsy purchase full audit (hand embroidery)\n\n")
        f.write(f"Generated: {generated}\n\n")
        f.write(f"Source: `{purchases_path}`\n\n")
        f.write(f"Library: `{root}`\n\n")
        f.write("## Summary\n\n")
        f.write("| Metric | Count |\n|--------|------:|\n")
        f.write(f"| Total purchases in export | {len(items)} |\n")
        f.write(f"| Excluded (non–hand-embroidery / physical) | {len(excluded)} |\n")
        f.write(f"| Hand-embroidery lines checked | {len(kept)} |\n")
        f.write(f"| **Found (title match)** | {summary['found_title']} |\n")
        f.write(f"| **Found (same download date)** | {summary['found_download_date']} |\n")
        f.write(f"| **Found total** | {summary['found_total']} |\n")
        f.write(f"| Whole-shop bundles (check link PDFs) | {summary['whole_shop_bundle']} |\n")
        f.write(f"| Weak guess only — review | {summary['weak_title_only']} |\n")
        f.write(f"| Not found | {summary['not_found']} |\n\n")
        f.write("### Excluded by reason\n\n")
        for reason, count in sorted(by_reason.items(), key=lambda x: -x[1]):
            f.write(f"- **{reason}**: {count}\n")
        f.write("\n## Not found\n\n")
        for r in sorted(
            [x for x in results if x["status"] == "not_found"],
            key=lambda x: x["paid"],
            reverse=True,
        ):
            f.write(f"- **{r['paid']}** — {r['title'][:100]}\n")
            if r.get("closest"):
                for c in r["closest"][:2]:
                    f.write(f"  - guess ({c['score']}): `{c['path']}`\n")
        f.write("\n## Weak title match only (verify)\n\n")
        for r in sorted(
            [x for x in results if x["status"] == "weak_title_only"],
            key=lambda x: x["paid"],
            reverse=True,
        ):
            f.write(
                f"- **{r['paid']}** — {r['title'][:90]} → `{r.get('match_path','')}` "
                f"(score {r.get('match_score')})\n"
            )
        f.write("\n## Found via download date (opaque Etsy names)\n\n")
        for r in sorted(
            [x for x in results if x["status"] == "found_download_date"],
            key=lambda x: x["paid"],
            reverse=True,
        ):
            f.write(f"- **{r['paid']}** — {r['title'][:80]}\n")
            f.write(f"  - `{r['match_path']}`\n")

    print(json.dumps(summary, indent=2))
    print(f"Wrote {out_json}")
    print(f"Wrote {md_path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
