#!/usr/bin/env python3
"""
Full inventory on one sheet for reconciliation:
  Pattern name | Folder | Listing title | Paid date | Type
  Left: every PDF on Drive (12k+ rows). Right: every Etsy purchase line (740 rows).
  Row numbers are not paired — compare/search across columns yourself.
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
DEFAULT_OUT = os.path.expanduser("~/Documents/pattern-library-full.xlsx")


def load_compare_module():
    spec = importlib.util.spec_from_file_location(
        "etsy_compare", HERE / "compare-etsy-purchases.py"
    )
    mod = importlib.util.module_from_spec(spec)
    assert spec.loader is not None
    spec.loader.exec_module(mod)
    return mod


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
    normalized = rel.replace("\\", "/")
    parts = normalized.split("/")
    if len(parts) <= 1:
        return "(root)"
    return parts[0]


def write_sheet(ws, headers: list[str], rows: list[list[str]]) -> None:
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
            if val:
                max_len = max(max_len, min(len(str(val)), 80))
        ws.column_dimensions[letter].width = min(max(max_len + 2, 12), 60)


def purchase_note(cmp, it: dict) -> str:
    title = it.get("Title") or ""
    desc = it.get("Description") or ""
    reason = cmp.exclude_reason(title, desc)
    if reason:
        return f"Excluded ({reason.replace('_', ' ')})"
    if cmp.is_whole_shop(title, desc):
        return "Whole shop bundle"
    return "Hand embroidery"


def main() -> int:
    purchases_path = sys.argv[1] if len(sys.argv) > 1 else DEFAULT_PURCHASES
    out_path = sys.argv[2] if len(sys.argv) > 2 else DEFAULT_OUT
    root = os.environ.get("PATTERN_LIBRARY_ROOT", DEFAULT_ROOT)

    cmp = load_compare_module()
    pdfs = cmp.walk_pdfs(root)
    display_names = cmp.load_manifest_names(root)
    purchases = cmp.load_purchases(purchases_path)

    drive_rows: list[list[str]] = []
    for rel, fn in pdfs:
        if should_skip_pdf(rel, fn):
            continue
        rel_norm = rel.replace("\\", "/")
        drive_rows.append(
            [
                pattern_label(rel_norm, fn, display_names),
                top_folder(rel_norm),
            ]
        )
    drive_rows.sort(key=lambda r: (r[1].lower(), r[0].lower()))

    etsy_rows: list[list[str]] = []
    for it in purchases:
        etsy_rows.append(
            [
                cmp.title_core(it.get("Title") or ""),
                it.get("Paid date") or "",
                purchase_note(cmp, it),
            ]
        )
    etsy_rows.sort(key=lambda r: (r[2], r[0].lower()))

    headers = [
        "Pattern name",
        "Folder",
        "Listing title",
        "Paid date",
        "Type",
    ]
    combined: list[list[str]] = []
    max_rows = max(len(drive_rows), len(etsy_rows))
    for i in range(max_rows):
        drive = drive_rows[i] if i < len(drive_rows) else ["", ""]
        etsy = etsy_rows[i] if i < len(etsy_rows) else ["", "", ""]
        combined.append([drive[0], drive[1], etsy[0], etsy[1], etsy[2]])

    wb = Workbook()
    ws = wb.active
    ws.title = "Patterns"
    write_sheet(ws, headers, combined)

    Path(out_path).parent.mkdir(parents=True, exist_ok=True)
    wb.save(out_path)

    hand = sum(1 for r in etsy_rows if r[2] == "Hand embroidery")
    whole = sum(1 for r in etsy_rows if r[2] == "Whole shop bundle")
    excl = len(etsy_rows) - hand - whole
    print(f"Drive pattern PDFs: {len(drive_rows)}")
    print(f"Etsy purchase lines: {len(etsy_rows)} (hand embroidery: {hand}, whole shop: {whole}, excluded: {excl})")
    print(f"Wrote {out_path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
