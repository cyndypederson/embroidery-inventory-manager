#!/usr/bin/env python3
"""
Build a single-sheet verification workbook:
  On Drive | Folder | Purchased on Etsy | Status
"""
from __future__ import annotations

import importlib.util
import os
import re
import sys
from pathlib import Path

from openpyxl import Workbook
from openpyxl.styles import Font
from openpyxl.utils import get_column_letter

HERE = Path(__file__).resolve().parent
DEFAULT_ROOT = (
    "/Users/cyndyp/Library/CloudStorage/GoogleDrive-capederson73@gmail.com"
    "/My Drive/etsy purchases"
)
DEFAULT_PURCHASES = os.path.expanduser("~/Downloads/purchases.json")
DEFAULT_OUT = os.path.expanduser("~/Documents/etsy-pattern-verification.xlsx")

MATCH_STRONG = 0.45
MATCH_REVIEW = 0.28


def load_compare_module():
    spec = importlib.util.spec_from_file_location(
        "etsy_compare", HERE / "compare-etsy-purchases.py"
    )
    mod = importlib.util.module_from_spec(spec)
    assert spec.loader is not None
    spec.loader.exec_module(mod)
    return mod


def is_link_only_basename(basename: str) -> bool:
    lower = basename.lower()
    if re.search(r"link", lower):
        return True
    if re.search(r"download\s*link", lower):
        return True
    if re.search(r"wholeshop|whole_shop|whole shop", lower):
        return True
    if re.search(r"collectionlink|accesslink", lower):
        return True
    if re.search(r"thankyou|thank-you|thank you", lower):
        return True
    if re.search(r"linkbundle|linkto", lower):
        return True
    if re.match(r"^0-thankyou", lower):
        return True
    return False


def should_skip_pdf(rel: str, fn: str) -> bool:
    if fn.startswith("._"):
        return True
    if "__MACOSX" in rel:
        return True
    if is_link_only_basename(fn):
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
    normalized = rel.replace("\\", "/")
    parts = normalized.split("/")
    if len(parts) <= 1:
        return "(root)"
    return parts[0]


def best_match_for_purchase(
    it: dict, index: list[dict], cmp
) -> tuple[dict | None, float]:
    title = it.get("Title") or ""
    hits = cmp.closest_pdf_matches(title, index, top_n=1, min_token=True)
    if not hits:
        return None, 0.0
    rel, _fn, score = hits[0]
    entry = next(e for e in index if e["rel"] == rel)
    return entry, float(score)


def write_sheet(ws, headers: list[str], rows: list[list[str]], header_bold: bool = True) -> None:
    ws.append(headers)
    if header_bold:
        for cell in ws[1]:
            cell.font = Font(bold=True)
    for row in rows:
        ws.append(row)
    for col_idx, _ in enumerate(headers, start=1):
        letter = get_column_letter(col_idx)
        max_len = len(headers[col_idx - 1])
        for row in ws.iter_rows(min_row=2, min_col=col_idx, max_col=col_idx):
            val = row[0].value
            if val:
                max_len = max(max_len, min(len(str(val)), 80))
        ws.column_dimensions[letter].width = min(max(max_len + 2, 12), 60)


def main() -> int:
    purchases_path = sys.argv[1] if len(sys.argv) > 1 else DEFAULT_PURCHASES
    out_path = sys.argv[2] if len(sys.argv) > 2 else DEFAULT_OUT
    root = os.environ.get("PATTERN_LIBRARY_ROOT", DEFAULT_ROOT)

    cmp = load_compare_module()
    items = cmp.load_purchases(purchases_path)
    pdfs = cmp.walk_pdfs(root)
    display_names = cmp.load_manifest_names(root)

    index = [
        e
        for e in cmp.build_pdf_index(
            [(rel, fn) for rel, fn in pdfs if not should_skip_pdf(rel, fn)],
            display_names,
        )
    ]

    kept: list[dict] = []
    whole_shop: list[dict] = []
    for it in items:
        title = it.get("Title") or ""
        desc = it.get("Description") or ""
        if cmp.exclude_reason(title, desc):
            continue
        if cmp.is_whole_shop(title, desc):
            whole_shop.append(it)
        else:
            kept.append(it)

    strong: list[tuple[float, dict, dict]] = []
    review: list[tuple[float, dict, dict]] = []
    missing_items: list[dict] = []

    for it in kept:
        entry, score = best_match_for_purchase(it, index, cmp)
        if entry is None or score < MATCH_REVIEW:
            missing_items.append(it)
            continue
        if score >= MATCH_STRONG:
            strong.append((score, it, entry))
        else:
            review.append((score, it, entry))

    rows: list[list[str]] = []

    for _score, it, entry in sorted(strong, key=lambda x: (-x[0], x[1].get("Paid date", ""))):
        rows.append(
            [
                pattern_label(entry["rel"], entry["fn"], display_names),
                top_folder(entry["rel"]),
                cmp.title_core(it.get("Title") or ""),
                "Matched",
            ]
        )
    for _score, it, entry in sorted(review, key=lambda x: (-x[0], x[1].get("Paid date", ""))):
        rows.append(
            [
                pattern_label(entry["rel"], entry["fn"], display_names),
                top_folder(entry["rel"]),
                cmp.title_core(it.get("Title") or ""),
                "Review",
            ]
        )
    for it in sorted(missing_items, key=lambda x: cmp.title_core(x.get("Title") or "").lower()):
        rows.append(
            [
                "",
                "",
                cmp.title_core(it.get("Title") or ""),
                "Not on drive",
            ]
        )
    for it in sorted(whole_shop, key=lambda x: cmp.title_core(x.get("Title") or "").lower()):
        rows.append(
            [
                "",
                "",
                cmp.title_core(it.get("Title") or ""),
                "Whole shop",
            ]
        )

    wb = Workbook()
    ws = wb.active
    ws.title = "Verification"
    write_sheet(ws, ["On Drive", "Folder", "Purchased on Etsy", "Status"], rows)

    Path(out_path).parent.mkdir(parents=True, exist_ok=True)
    wb.save(out_path)

    print(f"Purchases file: {purchases_path}")
    print(f"Drive PDFs indexed: {len(index)}")
    print(f"Hand-embroidery purchases: {len(kept)}")
    missing_count = len(missing_items)
    whole_count = len(whole_shop)
    print(f"Matched: {len(strong)} | Review: {len(review)} | Missing: {missing_count}")
    print(f"Whole shop lines: {whole_count} | Total rows: {len(rows)}")
    print(f"Wrote {out_path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
