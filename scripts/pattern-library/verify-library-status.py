#!/usr/bin/env python3
"""
One-shot pattern library verification: refresh audits (optional) and write VERIFICATION-CHECKLIST.md.
"""
from __future__ import annotations

import argparse
import csv
import importlib.util
import json
import os
import re
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path

HERE = Path(__file__).resolve().parent
PROJECT_ROOT = HERE.parent.parent
DEFAULT_ROOT = (
    "/Users/cyndyp/Library/CloudStorage/GoogleDrive-capederson73@gmail.com"
    "/My Drive/Embroidery"
)
DEFAULT_PURCHASES = os.path.expanduser("~/Downloads/purchases.json")
META_PATH = PROJECT_ROOT / "data" / "pattern-inventory.meta.json"
INVENTORY_CSV = PROJECT_ROOT / "data" / "pattern-inventory.csv"

# Link PDFs listed in WHOLESHOP-STATUS "Still empty" — slug guess from filename
# Min matching PDF rows in inventory (rel/canonical/filename) to treat a link bundle as merged.
LINK_PDF_INVENTORY_EVIDENCE: dict[str, tuple[list[str], int]] = {
    "TheUnraveledThreads_Whole_Shop_Bundle.pdf": (["unraveled"], 50),
    "WitchyCollectionLink.pdf": (["witchy"], 15),
    "HouseplantCollectionLink.pdf": (["houseplant"], 15),
    "WholeShopBundleFlossyTown.pdf": (["flossytown", "flossy_town"], 1),
    "SpringinMyStepLINK.pdf": (["springinmystep", "spring_in_my_step"], 1),
    "ONCEUPONATHREADCollectionLink.pdf": (["onceupon", "once_upon"], 1),
    "Winter_Christmas_Pattern_Bundle.pdf": (["christmas"], 200),
    "EmbroideryPatternsDownloadLink.pdf": (["andstitches", "unknown-shop"], 50),
    "LINKTODESIGNS.pdf": (["linktodesigns", "link_to_designs"], 1),
    "LinkToMyFlowerDesigns.pdf": (["linktomyflower", "flower_designs"], 1),
    "LinkToMyVases.pdf": (["linktomyvases", "vases"], 1),
    "WholeSHOPlink.pdf": (["unknown-shop"], 100),
    "link.pdf": (["unknown-shop"], 100),
    "GothmasCollectionLink.pdf": (["gothmas"], 1),
}

WHOLESHOP_GAP_PDFS = [
    "EmbroideryPatternsDownloadLink.pdf",
    "LINKTODESIGNS.pdf",
    "LinkToMyFlowerDesigns.pdf",
    "LinkToMyVases.pdf",
    "ONCEUPONATHREADCollectionLink.pdf",
    "SpringinMyStepLINK.pdf",
    "TheUnraveledThreads_Whole_Shop_Bundle.pdf",
    "WholeShopBundleFlossyTown.pdf",
    "Winter_Christmas_Pattern_Bundle.pdf",
    "WitchyCollectionLink.pdf",
    "GothmasCollectionLink.pdf",
    "HouseplantCollectionLink.pdf",
    "WholeSHOPlink.pdf",
    "link.pdf",
]

PHYSICAL_TITLE_HINTS = re.compile(
    r"pin|earring|hoop[s]?\b|drawer pull|knob|faux leather|keychain|mdf|sign rounds|"
    r"needle minder|gift box|journal|sterling silver|funko|herb bottle|spell jar|"
    r"shadow box|light box|papercut|wallet|jersey|poster|pet bowl|beading ornament kit|"
    r"wooden american flag|floss bobbin rack|color sample.*knob",
    re.I,
)

# Manual + search-backed resolutions for fuzzy audit "not_found" lines
NOT_FOUND_INVENTORY_HINTS: list[tuple[str, str]] = [
    (
        "Stickerei PDF Schnittmuster Snarky",
        "Snarky/ (bundle; e.g. EP_06_SnarkyQuotes.pdf or Dontbeabuttembroiderypattern.pdf)",
    ),
    ("Skeleton Hands Pattern", "Fall & Halloween/EP_03_SkeletonHands.pdf"),
    ("Home Sweet F*cking Home", "Snarky/EP_01_HomeSweetfckingHome.pdf"),
    (
        "Witch Herbs 3 Pattern Set",
        "Florals and Plants/DeadlyNightshade.pdf + PoisonHemlock.pdf + Henbane.pdf",
    ),
    ("calm down", "Snarky/HeSaidCalmDownPDF.pdf"),
    ("i will cut you", "Snarky/IWILLPDFPATTERN.pdf"),
    ("please don", "Snarky/YOUCANBESTUPIDPDFPATTERN.pdf (not people_are_stupid.pdf)"),
    ("Bookworm on Swing", "Animals/General/BookwormonSwingPDFPattern.pdf"),
    ("Hanging Suculent", "Florals and Plants/Hangingsuculent.pdf"),
    ("Please Leave By Nine", "Snarky/bb-pattern-kit-please-leave-by-nine.pdf"),
    ("Damn It Feels Good To Be a Gangster", "Snarky/bb-pattern-kit-damn-it-feels-good.pdf"),
    (
        "Safari Animal",
        "Baby & Kids/SAFARI_DOWNLOAD.pdf or safari_friends_*.pdf (LynnyLou bundle)",
    ),
    ("Shabby Chic Dresser Pulls", "Excluded — physical hardware, not a pattern PDF"),
]


def load_compare_module():
    spec = importlib.util.spec_from_file_location(
        "etsy_compare", HERE / "compare-etsy-purchases.py"
    )
    mod = importlib.util.module_from_spec(spec)
    assert spec.loader is not None
    spec.loader.exec_module(mod)
    return mod


def library_env() -> dict[str, str]:
    env = os.environ.copy()
    env.setdefault("PATTERN_LIBRARY_ROOT", DEFAULT_ROOT)
    return env


def wholeshop_link_root(library_root: Path) -> Path:
    override = os.environ.get("WHOLESHOP_LINK_ROOT")
    if override:
        return Path(override)
    sibling = library_root.parent / "Whole shop"
    if sibling.is_dir():
        return sibling
    nested = library_root / "Whole shop"
    if nested.is_dir():
        return nested
    return sibling


def run_refresh(purchases_path: str) -> None:
    env = library_env()
    subprocess.run(
        ["node", str(HERE / "export-pattern-inventory.js")],
        cwd=PROJECT_ROOT,
        check=True,
        env=env,
    )
    subprocess.run(
        [sys.executable, str(HERE / "compare-etsy-purchases.py"), purchases_path],
        cwd=PROJECT_ROOT,
        check=True,
        env=env,
    )


def count_unprocessed_pdfs(csv_path: Path) -> list[str]:
    if not csv_path.is_file():
        return []
    rows: list[str] = []
    with csv_path.open(newline="", encoding="utf-8") as f:
        for row in csv.DictReader(f):
            rel = row.get("rel_path") or ""
            if rel.startswith("_Unprocessed/"):
                rows.append(rel)
    return rows


def proposed_actions_count(catalog: Path) -> int:
    path = catalog / "proposed-actions.csv"
    if not path.is_file():
        return 0
    with path.open(newline="", encoding="utf-8") as f:
        reader = csv.reader(f)
        next(reader, None)
        return sum(1 for _ in reader)


def find_link_pdf(search_roots: list[Path], name: str) -> tuple[Path | None, Path | None]:
    """Return (file path, root searched) for first matching link PDF."""
    for root in search_roots:
        if not root.is_dir():
            continue
        for dirpath, _dirnames, filenames in os.walk(root):
            if "_Duplicates" in dirpath or "_catalog" in dirpath:
                continue
            if name in filenames:
                return Path(dirpath) / name, root
    return None, None


def downloads_slug_has_pdfs(download_roots: list[Path], slug: str) -> int:
    total = 0
    for root in download_roots:
        base = root / "Downloads" / slug
        if not base.is_dir():
            continue
        for dirpath, _dn, filenames in os.walk(base):
            for fn in filenames:
                if fn.lower().endswith(".pdf") and not fn.startswith("._"):
                    total += 1
    return total


def andstitches_style_count(inventory_path: Path) -> int:
    """PDFs whose stem starts with a 3–4 digit shop catalog number (common in And Stitches dumps)."""
    if not inventory_path.is_file():
        return 0
    count = 0
    with inventory_path.open(newline="", encoding="utf-8") as f:
        for row in csv.DictReader(f):
            stem = row.get("stem") or ""
            if re.match(r"^\d{3,4}_", stem) or re.match(r"^\d{3,4}[a-z]", stem):
                count += 1
    return count


def load_wholeshop_slugs(catalog: Path) -> dict[str, str]:
    path = catalog / "wholeshop-links.json"
    if not path.is_file():
        return {}
    data = json.loads(path.read_text(encoding="utf-8"))
    out: dict[str, str] = {}
    for shop in data.get("shops") or []:
        pdf = shop.get("sourcePdf")
        slug = shop.get("shopSlug")
        if pdf and slug:
            out[str(pdf)] = str(slug)
    return out


def inventory_keyword_count(inventory_path: Path, keywords: list[str]) -> int:
    if not inventory_path.is_file() or not keywords:
        return 0
    count = 0
    with inventory_path.open(newline="", encoding="utf-8") as f:
        for row in csv.DictReader(f):
            blob = " ".join(
                [
                    row.get("rel_path") or "",
                    row.get("canonical_rel_path") or "",
                    row.get("file_name") or "",
                    row.get("display_name") or "",
                ]
            ).lower()
            if any(k.lower() in blob for k in keywords):
                count += 1
    return count


def slug_pdfs_in_inventory(inventory_path: Path, slug: str) -> int:
    if not inventory_path.is_file():
        return 0
    needle = f"Whole shop/Downloads/{slug}/"
    count = 0
    with inventory_path.open(newline="", encoding="utf-8") as f:
        for row in csv.DictReader(f):
            canonical = (row.get("canonical_rel_path") or "").replace("\\", "/")
            if needle in canonical:
                count += 1
    return count


def slug_guess_from_pdf(name: str) -> list[str]:
    lower = name.lower()
    guesses: list[str] = []
    if "witchy" in lower:
        guesses.extend(["witchy", "witchy-collection"])
    if "gothmas" in lower:
        guesses.append("gothmas")
    if "houseplant" in lower:
        guesses.append("houseplant")
    if "unraveled" in lower:
        guesses.append("theunraveledthreads")
    if "flossytown" in lower:
        guesses.append("flossytown")
    if "onceuponathread" in lower:
        guesses.append("onceuponathread")
    if "winter" in lower and "christmas" in lower:
        guesses.append("winter-christmas")
    if lower == "link.pdf":
        guesses.append("unknown-shop")
    if "wholeshoplink" in lower.replace("_", ""):
        guesses.append("unknown-shop")
    stem = re.sub(r"[^a-z0-9]+", "-", lower.replace(".pdf", "")).strip("-")
    if stem:
        guesses.append(stem[:40])
    return guesses


def wholeshop_gap_status(
    library_root: Path,
    link_root: Path,
    inventory_path: Path,
    link_slugs: dict[str, str],
) -> list[dict]:
    link_search = [link_root, library_root / "Whole shop", library_root]
    download_roots = [link_root, library_root / "Whole shop"]
    rows: list[dict] = []
    for pdf_name in WHOLESHOP_GAP_PDFS:
        found, found_root = find_link_pdf(link_search, pdf_name)
        if found and found_root:
            try:
                pdf_note = str(found.relative_to(found_root))
                if found_root != library_root:
                    pdf_note = f"{found_root.name}/{pdf_note}"
            except ValueError:
                pdf_note = str(found)
        else:
            pdf_note = "not found on disk"
        slug_counts: list[tuple[str, int, str]] = []
        slug_candidates = list(slug_guess_from_pdf(pdf_name))
        if pdf_name in link_slugs and link_slugs[pdf_name] not in slug_candidates:
            slug_candidates.insert(0, link_slugs[pdf_name])
        for slug in slug_candidates:
            on_disk = downloads_slug_has_pdfs(download_roots, slug)
            in_library = slug_pdfs_in_inventory(inventory_path, slug)
            by_slug_name = inventory_keyword_count(
                inventory_path, [slug, slug.replace("-", "_"), slug.replace("-", "")]
            )
            n = max(on_disk, in_library, by_slug_name)
            if n:
                src = "Downloads" if on_disk else "Embroidery (sorted)"
                slug_counts.append((slug, n, src))
        if slug_counts:
            status = "downloaded"
            detail = "; ".join(f"{s}: {n} PDFs ({src})" for s, n, src in slug_counts)
        else:
            special: tuple[str, str] | None = None
            if pdf_name == "EmbroideryPatternsDownloadLink.pdf":
                n = andstitches_style_count(inventory_path)
                if n >= 500:
                    special = (
                        "merged_to_embroidery",
                        f"~{n} numbered catalog PDFs in Embroidery (typical And Stitches / embroidery-s dump)",
                    )
            elif pdf_name in ("link.pdf", "WholeSHOPlink.pdf", "Accesslink_Wholeshop.pdf"):
                n = andstitches_style_count(inventory_path)
                if n >= 500:
                    special = (
                        "merged_to_embroidery",
                        f"Bulk numbered patterns in library (~{n}); generic whole-shop link",
                    )
            elif pdf_name == "GothmasCollectionLink.pdf":
                hits = inventory_keyword_count(inventory_path, ["apothecary", "gothmas"])
                if hits >= 10:
                    special = (
                        "merged_to_embroidery",
                        f"~{hits} apothecary/gothmas-tagged files (Gothmas shares Drive folder with Apothecary link)",
                    )
            if special:
                status, detail = special
            else:
                evidence = LINK_PDF_INVENTORY_EVIDENCE.get(pdf_name)
                if evidence:
                    keywords, need = evidence
                    hits = inventory_keyword_count(inventory_path, keywords)
                    if hits >= need:
                        status = "merged_to_embroidery"
                        detail = f"~{hits} inventory row(s) match {keywords!r} (sorted out of Downloads/)"
                    else:
                        status = "needs_browser_download"
                        detail = (
                            f"Only {hits} inventory hit(s) for {keywords!r} (need {need}); "
                            "re-open link PDF Drive folder or re-download"
                        )
                else:
                    status = "needs_browser_download"
                    detail = "No Downloads/ slug and no sorted Embroidery files for guessed slug"
        rows.append(
            {
                "pdf": pdf_name,
                "link_pdf_location": pdf_note,
                "status": status,
                "detail": detail,
            }
        )
    return rows


def classify_possible(title: str) -> str:
    if PHYSICAL_TITLE_HINTS.search(title):
        return "ignore_physical_goods"
    return "review_pattern_match"


def build_review_queue(audit: dict) -> dict:
    not_found = [r for r in audit.get("rows", []) if r.get("status") == "not_found"]
    possible = [r for r in audit.get("rows", []) if r.get("status") == "possible"]
    whole_shop = [r for r in audit.get("rows", []) if r.get("status") == "whole_shop_bundle"]
    pattern_possible = [r for r in possible if classify_possible(r.get("title", "")) == "review_pattern_match"]
    ignore_possible = [r for r in possible if r not in pattern_possible]
    return {
        "not_found": not_found,
        "whole_shop": whole_shop,
        "pattern_possible": pattern_possible,
        "ignore_possible": ignore_possible,
    }


def human_queue_size(queue: dict) -> int:
    return (
        len(queue["not_found"])
        + len(queue["whole_shop"])
        + len(queue["pattern_possible"])
    )


def write_checklist(
    catalog: Path,
    audit: dict,
    meta: dict,
    unprocessed: list[str],
    proposed_n: int,
    wholeshop: list[dict],
    queue: dict,
    purchases_path: str,
) -> Path:
    ts = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    out = catalog / "VERIFICATION-CHECKLIST.md"
    summary = audit.get("summary") or {}
    gaps_open = sum(
        1 for w in wholeshop if w["status"] not in ("downloaded", "merged_to_embroidery")
    )
    hygiene_ok = len(unprocessed) == 0 and proposed_n == 0
    etsy_ok = summary.get("not_found", 0) == 0 and human_queue_size(queue) == len(queue["whole_shop"])
    # whole_shop always needs manual verification of bundle completeness
    done = hygiene_ok and summary.get("not_found", 0) == 0 and gaps_open == 0

    lines: list[str] = []
    lines.append("# Pattern library verification checklist\n")
    lines.append(f"Generated: {ts}\n\n")
    lines.append(f"**Human review queue:** {human_queue_size(queue)} purchase lines "
                 f"(plus {gaps_open} whole-shop Drive gaps if not downloaded)\n\n")
    lines.append(f"**Am I done?** {'Yes — spot-check whole-shop bundles only' if done else 'Not yet — see sections below'}\n\n")

    lines.append("## Etsy purchases\n\n")
    lines.append(f"- Purchases file: `{purchases_path}`\n")
    lines.append(f"- Audit: `_catalog/ETSY-PURCHASE-AUDIT.md` "
                 f"(generated {audit.get('generatedAt', '?')})\n")
    lines.append("| Metric | Count |\n|--------|------:|\n")
    for key in ("matched", "possible", "not_found", "whole_shop_bundle"):
        label = key.replace("_", " ")
        lines.append(f"| {label} | {summary.get(key, 0)} |\n")
    lines.append(f"| Excluded (non-pattern) | {audit.get('excluded', '?')} |\n")
    lines.append(f"| PDFs on disk | {audit.get('pdfCountOnDisk', '?')} |\n\n")
    lines.append(f"- Pattern ambiguities to review: **{len(queue['pattern_possible'])}**\n")
    lines.append(f"- False-positive \"possible\" (physical goods): **{len(queue['ignore_possible'])}** — no action\n")
    lines.append(f"- Not found: **{len(queue['not_found'])}**\n")
    lines.append(f"- Whole-shop purchase lines: **{len(queue['whole_shop'])}** "
                 "(verify via link PDFs / Downloads/, not title match)\n\n")

    lines.append("## Whole shop (Drive link gaps)\n\n")
    lines.append("See also `_catalog/WHOLESHOP-STATUS.md`. "
                 "Use `node scripts/pattern-library/open-wholeshop-in-browser.js --pdf <name>` for private folders.\n\n")
    lines.append("| Link PDF | Status | Notes |\n|----------|--------|-------|\n")
    for w in wholeshop:
        lines.append(
            f"| `{w['pdf']}` | {w['status']} | {w['detail']} ({w['link_pdf_location']}) |\n"
        )

    lines.append("\n## Library hygiene\n\n")
    lines.append(f"| Check | Value |\n|-------|------:|\n")
    lines.append(f"| PDF rows in inventory | {meta.get('totalRows', '?')} |\n")
    lines.append(f"| Missing SHA-256 in manifest | {meta.get('missingSha256', '?')} |\n")
    lines.append(f"| Files under `_Unprocessed/` | {len(unprocessed)} |\n")
    lines.append(f"| Rows in `proposed-actions.csv` | {proposed_n} |\n\n")
    if unprocessed:
        lines.append("### `_Unprocessed/` paths\n\n")
        for p in unprocessed:
            lines.append(f"- `{p}`\n")
        lines.append("\n")

    lines.append("## Review queue (work these only)\n\n")
    lines.append("Full detail: `_catalog/ETSY-REVIEW-QUEUE.md`\n\n")
    lines.append("### Not found\n\n")
    if queue["not_found"]:
        for r in queue["not_found"]:
            title = (r.get("title") or "")[:100]
            lines.append(f"- **{r.get('paid', '')}** — {title}\n")
    else:
        lines.append("- (none)\n")
    lines.append("\n### Whole shop purchase lines\n\n")
    for r in queue["whole_shop"]:
        title = (r.get("title") or "")[:100]
        lines.append(f"- **{r.get('paid', '')}** — {title}\n")
    lines.append("\n### Possible matches (patterns only)\n\n")
    for r in queue["pattern_possible"][:30]:
        lines.append(
            f"- ({r.get('match_score')}) **{r.get('paid', '')}** — "
            f"{(r.get('title') or '')[:70]} → `{r.get('match_path', '')}`\n"
        )
    if len(queue["pattern_possible"]) > 30:
        lines.append(f"\n… and {len(queue['pattern_possible']) - 30} more in ETSY-REVIEW-QUEUE.md\n")

    out.write_text("".join(lines), encoding="utf-8")
    return out


def write_resolutions_md(catalog: Path, queue: dict) -> Path:
    out = catalog / "ETSY-REVIEW-RESOLUTIONS.md"
    lines: list[str] = []
    lines.append("# Not found — resolution notes\n\n")
    lines.append(
        "Automated title matching missed these; most files **are on Drive** under different names. "
        "Use this list instead of re-buying.\n\n"
    )
    for r in queue["not_found"]:
        title = r.get("title") or ""
        lines.append(f"## {r.get('paid', '')}\n\n")
        lines.append(f"**Etsy:** {title}\n\n")
        resolved = False
        for needle, hint in NOT_FOUND_INVENTORY_HINTS:
            if needle.lower() in title.lower():
                lines.append(f"**Resolution:** {hint}\n\n")
                resolved = True
                break
        if not resolved:
            cm = (r.get("closest_matches") or [{}])[0]
            if cm.get("path"):
                lines.append(
                    f"**Best guess on drive:** `{cm.get('path')}` (score {cm.get('score')})\n\n"
                )
            else:
                lines.append("**Resolution:** Re-download from Etsy or search Drive manually.\n\n")
    out.write_text("".join(lines), encoding="utf-8")
    return out


def write_review_queue_md(catalog: Path, queue: dict) -> Path:
    out = catalog / "ETSY-REVIEW-QUEUE.md"
    lines: list[str] = []
    lines.append("# Etsy review queue\n\n")
    lines.append("Work **not_found**, **whole_shop**, and **pattern_possible** only. "
                 "Skip `ignore_possible` (physical goods mis-tagged as embroidery).\n\n")

    lines.append("## Not found\n\n")
    for r in queue["not_found"]:
        cm = (r.get("closest_matches") or [{}])[0]
        hint = f" _(best {cm.get('score', '?')}: `{cm.get('path', '')}`)_" if cm.get("path") else ""
        lines.append(f"- **{r.get('paid', '')}** — {r.get('title', '')}{hint}\n")

    lines.append("\n## Whole shop bundles\n\n")
    for r in queue["whole_shop"]:
        lines.append(f"- **{r.get('paid', '')}** — {r.get('title', '')}\n")

    lines.append("\n## Possible — review pattern match\n\n")
    for r in queue["pattern_possible"]:
        lines.append(
            f"- ({r.get('match_score')}) **{r.get('paid', '')}** — {r.get('title', '')}\n"
            f"  → `{r.get('match_path', '')}`\n"
        )

    lines.append("\n## Possible — ignore (physical / not a PDF pattern)\n\n")
    for r in queue["ignore_possible"]:
        lines.append(f"- ({r.get('match_score')}) {r.get('title', '')[:120]}\n")

    out.write_text("".join(lines), encoding="utf-8")
    return out


def main() -> int:
    parser = argparse.ArgumentParser(description="Pattern library verification checklist")
    parser.add_argument(
        "purchases",
        nargs="?",
        default=DEFAULT_PURCHASES,
        help="Path to Etsy purchases.json",
    )
    parser.add_argument(
        "--refresh",
        action="store_true",
        help="Re-run export-pattern-inventory.js and compare-etsy-purchases.py first",
    )
    args = parser.parse_args()
    purchases_path = os.path.expanduser(args.purchases)
    root = Path(os.environ.get("PATTERN_LIBRARY_ROOT", DEFAULT_ROOT))
    catalog = root / "_catalog"

    if args.refresh:
        if not os.path.isfile(purchases_path):
            print(f"Missing purchases file: {purchases_path}", file=sys.stderr)
            return 1
        run_refresh(purchases_path)

    audit_path = catalog / "etsy-purchase-audit.json"
    if not audit_path.is_file():
        print("No etsy-purchase-audit.json — run with --refresh or compare-etsy-purchases.py first", file=sys.stderr)
        return 1

    audit = json.loads(audit_path.read_text(encoding="utf-8"))
    meta = {}
    if META_PATH.is_file():
        meta = json.loads(META_PATH.read_text(encoding="utf-8"))

    unprocessed = count_unprocessed_pdfs(INVENTORY_CSV)
    proposed_n = proposed_actions_count(catalog)
    link_root = wholeshop_link_root(root)
    link_slugs = load_wholeshop_slugs(catalog)
    wholeshop = wholeshop_gap_status(root, link_root, INVENTORY_CSV, link_slugs)
    queue = build_review_queue(audit)

    catalog.mkdir(parents=True, exist_ok=True)
    checklist = write_checklist(
        catalog, audit, meta, unprocessed, proposed_n, wholeshop, queue, purchases_path
    )
    review_md = write_review_queue_md(catalog, queue)
    resolutions_md = write_resolutions_md(catalog, queue)
    wholeshop_md = catalog / "WHOLESHOP-STATUS.md"
    ws_lines = [
        "# Whole shop link status\n\n",
        f"Generated: {datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')}\n\n",
        f"Link PDF folder: `{link_root}`\n\n",
        "| Link PDF | Status | Notes |\n|----------|--------|-------|\n",
    ]
    for w in wholeshop:
        ws_lines.append(
            f"| `{w['pdf']}` | {w['status']} | {w['detail']} ({w['link_pdf_location']}) |\n"
        )
    wholeshop_md.write_text("".join(ws_lines), encoding="utf-8")

    print(f"Human review queue: {human_queue_size(queue)} lines")
    print(f"Whole-shop Drive gaps (needs_browser_download): "
          f"{sum(1 for w in wholeshop if w['status'] != 'downloaded')}")
    print(f"_Unprocessed PDFs: {len(unprocessed)}; proposed-actions rows: {proposed_n}")
    print(f"Wrote {checklist}")
    print(f"Wrote {review_md}")
    print(f"Wrote {resolutions_md}")
    print(f"Wrote {wholeshop_md}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
