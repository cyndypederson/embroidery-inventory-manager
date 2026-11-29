#!/usr/bin/env python3
"""
One row per pattern PDF on the Embroidery library with Etsy purchase date (when known).

Columns: Pattern name | Folder | Drive location | Etsy listing title | Purchase date
No transaction / order IDs.
"""
from __future__ import annotations

import importlib.util
import os
import re
import sys
from datetime import datetime
from pathlib import Path

from openpyxl import Workbook
from openpyxl.styles import Font
from openpyxl.utils import get_column_letter

HERE = Path(__file__).resolve().parent


def load_module(name: str, filename: str):
    spec = importlib.util.spec_from_file_location(name, HERE / filename)
    mod = importlib.util.module_from_spec(spec)
    assert spec.loader is not None
    spec.loader.exec_module(mod)
    return mod


cmp = load_module("etsy_compare", "compare-etsy-purchases.py")
audit = load_module("etsy_audit", "audit-etsy-with-download-dates.py")

DEFAULT_ROOT = cmp.DEFAULT_ROOT
DEFAULT_PURCHASES = os.path.expanduser("~/Downloads/purchases.json")
DEFAULT_OUT = os.path.expanduser("~/Documents/embroidery-patterns-purchases.xlsx")

STRONG = 0.45
WEAK = 0.28


def should_skip_pdf(rel: str, fn: str) -> bool:
    if fn.startswith("._"):
        return True
    if "__MACOSX" in rel:
        return True
    return False


def humanize_pattern_name(raw: str) -> str:
    s = re.sub(r"\s\(\d+\)$", "", raw, flags=re.I)
    s = s.replace("_", " ").replace("-", " ")
    s = re.sub(r"\s+", " ", s).strip()
    return s


def pattern_label(rel: str, fn: str, display_names: dict[str, str]) -> str:
    stem = os.path.splitext(fn)[0]
    raw = display_names.get(rel.replace("\\", "/"), stem)
    return humanize_pattern_name(raw)


def top_folder(rel: str) -> str:
    parts = rel.replace("\\", "/").split("/")
    return parts[0] if len(parts) > 1 else "(root)"


def pdf_mtime_day(root: str, rel: str) -> str:
    full = os.path.join(root, rel.replace("/", os.sep))
    try:
        m = os.path.getmtime(full)
    except OSError:
        return ""
    return datetime.fromtimestamp(m).strftime("%Y-%m-%d")


def write_sheet(ws, headers: list[str], rows: list[list]) -> None:
    ws.append(headers)
    for cell in ws[1]:
        cell.font = Font(bold=True)
    for row in rows:
        ws.append(row)
    for col_idx, header in enumerate(headers, start=1):
        letter = get_column_letter(col_idx)
        max_len = len(header)
        for row in ws.iter_rows(min_row=2, min_col=col_idx, max_col=col_idx):
            val = row[0].value
            if val is not None:
                max_len = max(max_len, min(len(str(val)), 100))
        ws.column_dimensions[letter].width = min(max(max_len + 2, 12), 72)


def main() -> int:
    purchases_path = sys.argv[1] if len(sys.argv) > 1 else DEFAULT_PURCHASES
    out_path = sys.argv[2] if len(sys.argv) > 2 else DEFAULT_OUT
    root = os.environ.get("PATTERN_LIBRARY_ROOT", DEFAULT_ROOT)

    purchases = cmp.load_purchases(purchases_path)
    pdfs = cmp.walk_pdfs(root)
    display_names = cmp.load_manifest_names(root)

    index = [
        e
        for e in cmp.build_pdf_index(
            [(rel, fn) for rel, fn in pdfs if not should_skip_pdf(rel, fn)],
            display_names,
        )
    ]
    by_rel = {e["rel"]: e for e in index}

    # Pass 1: assign purchases to PDFs (greedy by score, each PDF at most once)
    assigned_pdf: dict[str, dict] = {}
    assigned_purchase_ids: set[int] = set()

    purchase_candidates: list[tuple[float, dict, dict]] = []
    for it in purchases:
        title = it.get("Title") or ""
        desc = it.get("Description") or ""
        if cmp.exclude_reason(title, desc):
            continue
        if cmp.is_whole_shop(title, desc):
            continue
        match_path, score = cmp.best_pdf_match(title, index)
        if not match_path or score < WEAK:
            continue
        entry = by_rel[match_path]
        if audit.is_strong_title_match(title, match_path, entry["fn"], score):
            purchase_candidates.append((score, it, entry))

    purchase_candidates.sort(key=lambda x: -x[0])
    for score, it, entry in purchase_candidates:
        rel = entry["rel"]
        if rel in assigned_pdf:
            continue
        pid = id(it)
        if pid in assigned_purchase_ids:
            continue
        assigned_pdf[rel] = {
            "title": cmp.title_core(it.get("Title") or ""),
            "paid": it.get("Paid date") or "",
            "method": "etsy_title",
            "score": round(score, 3),
        }
        assigned_purchase_ids.add(pid)

    # Pass 2: same-day download assignment for unassigned PDFs (opaque Etsy names)
    pdfs_by_day: dict[str, list[str]] = {}
    for rel in by_rel:
        day = pdf_mtime_day(root, rel)
        if day:
            pdfs_by_day.setdefault(day, []).append(rel)

    pending_by_day: dict[str, list[dict]] = {}
    for it in purchases:
        title = it.get("Title") or ""
        desc = it.get("Description") or ""
        if cmp.exclude_reason(title, desc) or cmp.is_whole_shop(title, desc):
            continue
        paid = it.get("Paid date") or ""
        if not paid:
            continue
        if id(it) in assigned_purchase_ids:
            continue
        pending_by_day.setdefault(paid, []).append(it)

    audit_path = os.path.join(root, "_catalog", "etsy-purchase-full-audit.json")
    if os.path.isfile(audit_path):
        import json

        with open(audit_path, encoding="utf-8") as f:
            audit_doc = json.load(f)
        for row in audit_doc.get("rows") or []:
            if row.get("status") not in ("found_title", "found_download_date"):
                continue
            rel = (row.get("match_path") or "").replace("\\", "/")
            if not rel or rel in assigned_pdf:
                continue
            assigned_pdf[rel] = {
                "title": row.get("titleCore") or cmp.title_core(row.get("title") or ""),
                "paid": row.get("paid") or "",
                "method": row.get("status", "audit"),
                "score": row.get("match_score") or "",
            }

    for day, items in pending_by_day.items():
        pool = [r for r in pdfs_by_day.get(day, []) if r not in assigned_pdf]
        pool.sort(
            key=lambda r: (
                0 if audit.looks_like_etsy_dump(by_rel[r]["fn"]) else 1,
                by_rel[r]["fn"].lower(),
            )
        )
        for it in items:
            title = it.get("Title") or ""
            best_rel = None
            best_ov = -1
            for rel in pool:
                ov = audit.distinctive_overlap(title, rel, by_rel[rel]["fn"])
                if ov > best_ov:
                    best_ov = ov
                    best_rel = rel
            if best_rel is None and len(pool) == 1 and len(items) == 1:
                best_rel = pool[0]
            if best_rel is None and pool and len(pool) == len(items):
                if all(audit.looks_like_etsy_dump(by_rel[r]["fn"]) for r in pool):
                    idx = items.index(it)
                    if idx < len(pool):
                        best_rel = pool[idx]
            if best_rel:
                assigned_pdf[best_rel] = {
                    "title": cmp.title_core(title),
                    "paid": day,
                    "method": "download_date",
                    "score": "",
                }
                assigned_purchase_ids.add(id(it))
                pool = [r for r in pool if r != best_rel]

    rows: list[list] = []
    for rel in sorted(by_rel.keys(), key=lambda r: (top_folder(r).lower(), r.lower())):
        entry = by_rel[rel]
        fn = entry["fn"]
        full_path = os.path.join(root, rel.replace("/", os.sep))
        meta = assigned_pdf.get(rel)
        if meta:
            listing = meta["title"]
            paid = meta["paid"]
            match_note = meta["method"]
        else:
            listing = ""
            paid = ""
            match_note = ""

        rows.append(
            [
                pattern_label(rel, fn, display_names),
                top_folder(rel),
                full_path,
                rel.replace("\\", "/"),
                listing,
                paid,
                match_note,
            ]
        )

    headers = [
        "Pattern name",
        "Folder",
        "Drive location",
        "Path under Embroidery",
        "Etsy listing title",
        "Purchase date",
        "Match method",
    ]

    wb = Workbook()
    ws = wb.active
    ws.title = "Patterns"
    write_sheet(ws, headers, rows)

    matched = sum(1 for r in rows if r[5])
    blank = len(rows) - matched

    catalog_out = os.path.join(root, "_catalog", "PATTERN-PURCHASES.xlsx")
    Path(out_path).parent.mkdir(parents=True, exist_ok=True)
    wb.save(out_path)
    wb.save(catalog_out)

    print(f"Library: {root}")
    print(f"Purchases: {purchases_path}")
    print(f"Pattern PDFs: {len(rows)}")
    print(f"With purchase date: {matched}")
    print(f"No purchase date: {blank}")
    print(f"Wrote {out_path}")
    print(f"Wrote {catalog_out}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
