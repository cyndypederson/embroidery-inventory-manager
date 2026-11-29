#!/usr/bin/env python3
"""
Compare Etsy purchases.json to on-disk hand-embroidery PDFs.
Excludes machine embroidery, laser/SVG kits, knitting/crochet, etc.
"""
from __future__ import annotations

import csv
import html
import json
import os
import re
import sys
from datetime import datetime, timezone
from difflib import SequenceMatcher

DEFAULT_ROOT = (
    "/Users/cyndyp/Library/CloudStorage/GoogleDrive-capederson73@gmail.com"
    "/My Drive/Embroidery"
)

STOP = {
    "a", "an", "the", "and", "or", "for", "with", "to", "of", "in", "on", "at",
    "hand", "embroidery", "pattern", "patterns", "pdf", "digital", "download",
    "file", "files", "design", "designs", "template", "templates", "instant",
    "your", "you", "this", "that", "from", "shop", "bundle", "whole", "access",
    "lifetime", "current", "future", "all", "listing", "listings", "mega",
}


def load_purchases(path: str) -> list[dict]:
    with open(path, encoding="utf-8") as f:
        s = f.read()
    dec = json.JSONDecoder()
    idx = 0
    items: list[dict] = []
    while idx < len(s):
        while idx < len(s) and s[idx].isspace():
            idx += 1
        if idx >= len(s):
            break
        obj, end = dec.raw_decode(s, idx)
        idx = end
        if isinstance(obj, list):
            items.extend(obj)
        elif isinstance(obj, dict):
            items.append(obj)
    return items


def exclude_reason(title: str, desc: str) -> str | None:
    text = f"{title} {desc}".lower()
    if re.search(r"\bmachine embroidery\b", text):
        return "machine_embroidery"
    if re.search(r"\bembroidery machine\b", text):
        return "machine_embroidery"
    if re.search(r"\bin the hoop\b|\bith pattern\b|\bith embroidery\b", text):
        return "in_the_hoop"
    if re.search(r"\b(pes|dst|jef|exp|vp3|hus|xxx)\b", text):
        return "machine_file_format"
    if "glowforge" in text or re.search(r"\blaser\s*(cut|cutting|engrav)", text):
        return "laser_cut"
    if "svg" in text and re.search(r"cut file|laser|glowforge|wood embroidery pattern", text):
        return "svg_laser_kit"
    if re.search(r"\b(knitting|crochet|quilt pattern|sewing pattern)\b", text):
        return "not_hand_embroidery_craft"
    if re.search(r"\b(sublimation|dtf transfer|printable sticker)\b", text):
        return "not_embroidery"
    if re.search(r"\b(clipart|digital paper|wedding invite)\b", text):
        return "not_embroidery"
    if re.search(
        r"\b(fabric|fat quarter|cotton linen|linen blend|material\b.*\bembroidery material)",
        text,
    ):
        return "physical_supplies"
    if re.search(r"\b(apple watch band|watch band|solar-powered|garden lights)\b", text):
        return "physical_goods"
    if re.search(r"\b(engraved pocket knife|personalized gift knives)\b", text):
        return "physical_goods"
    if re.search(r"\bembroidery kit\b.*\b(stand|floss included|beads)\b", text):
        return "physical_kit"
    if re.search(
        r"\b(enamel pin|soft enamel|hard enamel|lapel pin|funko pop inspired pin)\b",
        text,
    ):
        return "physical_goods"
    if re.search(r"\b(needle minder|needle threader|threader)\b", text) and not re.search(
        r"\bpdf\b|\bdigital download\b|\bpattern\b", text
    ):
        return "physical_goods"
    if re.search(
        r"\b(earring|ear jacket|stud earrings|huggie hoop|nose stud|sterling silver)\b",
        text,
    ):
        return "physical_goods"
    if re.search(
        r"\b(drawer pull|dresser pull|knob cover|cabinet knob|cabinet handle|"
        r"furniture hardware|kitchen cabinet handle)\b",
        text,
    ):
        return "physical_goods"
    if re.search(r"\b(apothecary bottles|spell jars|herb bottle|herbs in jars)\b", text):
        return "physical_goods"
    if re.search(r"\b(shadow box|light box|papercut template)\b", text) and re.search(
        r"\bsvg\b|\bpng\b", text
    ):
        return "not_embroidery"
    if re.search(r"\b(macrame cat plant hanger|leather star shoulder|bi-fold wallet)\b", text):
        return "physical_goods"
    if re.search(r"\b(basketball jersey|vintage.*shirt|concert poster)\b", text):
        return "physical_goods"
    if re.search(r"\b(faux leather|glitter faux leather|steering wheel.*sticker|keychain)\b", text):
        return "physical_goods"
    if re.search(r"\b(beechwood embroidery hoop|embroidery hoop[s]?\s*[,\-–]\s*\d)", text):
        return "physical_goods"
    if re.search(r"\b(bead embroidery kit|needle felting kit|get well gift box)\b", text):
        return "physical_kit"
    if re.search(
        r"\b(hand-painted mdf|interchangeable sign rounds|sign rounds)\b",
        text,
    ):
        return "physical_goods"
    if re.search(r"\b(journal|grief journal|memorial gift)\b", text) and not re.search(
        r"\bpdf\b|\bdigital\b|\bpattern\b", text
    ):
        return "not_embroidery"
    return None


def is_whole_shop(title: str, desc: str) -> bool:
    text = f"{title} {desc}".lower()
    if not re.search(
        r"whole\s*shop|full\s*shop|all\s*shop\s*bundle|shop\s+bundle|lifetime access",
        text,
    ):
        return False
    # Single holiday/listing bundles are not Etsy "whole shop" downloads.
    if re.search(r"\b\d+\s*pattern", text) and "whole shop" not in text:
        return False
    return True


def tokenize(s: str) -> set[str]:
    words = re.findall(r"[a-z0-9]+", s.lower())
    return {w for w in words if len(w) > 2 and w not in STOP}


def to_snake(name: str) -> str:
    base = re.sub(r"\.[^.]+$", "", name)
    base = re.sub(r"\s\(\d+\)$", "", base, flags=re.I)
    base = re.sub(r"([a-z])([A-Z])", r"\1_\2", base)
    base = re.sub(r"[^a-zA-Z0-9]+", "_", base)
    base = re.sub(r"_+", "_", base).strip("_").lower()
    return base


def collapse_snake(snake: str) -> str:
    return snake.replace("_", "")


def names_agree(a: str, b: str) -> bool:
    na, nb = collapse_snake(a), collapse_snake(b)
    if not na or not nb:
        return False
    if na == nb:
        return True
    if len(na) >= 8 and len(nb) >= 8 and (na in nb or nb in na):
        return True
    return False


def title_core(title: str) -> str:
    t = html.unescape(re.sub(r"<[^>]+>", " ", title))
    t = t.split(",")[0].split("|")[0].strip()
    t = re.sub(r"\([^)]*\)", " ", t)
    t = re.sub(
        r"\b(pdf|digital download|instant download|hand embroidery pattern|"
        r"embroidery pattern|pattern only|diy embroidery|hoop art)\b",
        " ",
        t,
        flags=re.I,
    )
    t = re.sub(r"\s+", " ", t).strip()
    return t


def walk_pdfs(root: str) -> list[tuple[str, str]]:
    skip_top = {"_Duplicates", "_catalog"}
    out: list[tuple[str, str]] = []
    for dirpath, dirnames, filenames in os.walk(root):
        rel_dir = os.path.relpath(dirpath, root)
        if rel_dir == ".":
            parts: list[str] = []
        else:
            parts = rel_dir.split(os.sep)
        if parts and parts[0] in skip_top:
            dirnames.clear()
            continue
        if parts[:2] == ["Whole shop", "Downloads"]:
            pass  # may still have stragglers
        for fn in filenames:
            if not fn.lower().endswith(".pdf"):
                continue
            rel = os.path.join(rel_dir, fn) if rel_dir != "." else fn
            out.append((rel.replace("\\", "/"), fn))
    return out


def load_manifest_names(root: str) -> dict[str, str]:
    """sha256 -> displayName (if any)."""
    path = os.path.join(root, "_catalog", "manifest.json")
    if not os.path.isfile(path):
        return {}
    data = json.load(open(path, encoding="utf-8"))
    out: dict[str, str] = {}
    for _sha, meta in (data.get("files") or {}).items():
        if isinstance(meta, dict) and meta.get("displayName"):
            rel = meta.get("relPath") or meta.get("finalPath") or ""
            if rel:
                out[rel.replace("\\", "/")] = meta["displayName"]
    return out


def build_pdf_index(pdfs: list[tuple[str, str]], display_names: dict[str, str]) -> list[dict]:
    index: list[dict] = []
    for rel, fn in pdfs:
        base = os.path.splitext(fn)[0]
        label = display_names.get(rel, base)
        snake = to_snake(label) or to_snake(base)
        index.append(
            {
                "rel": rel,
                "fn": fn,
                "snake": snake,
                "collapsed": collapse_snake(snake),
                "tokens": tokenize(f"{label} {base}"),
            }
        )
    return index


def score_pair(title: str, entry: dict) -> float:
    core = title_core(title)
    title_snake = to_snake(core)
    title_collapsed = collapse_snake(title_snake)
    title_toks = tokenize(core)
    if not title_toks:
        return 0.0

    file_toks = entry["tokens"]
    overlap = title_toks & file_toks
    token_score = len(overlap) / max(len(title_toks), 1) if overlap else 0.0

    seq_snake = SequenceMatcher(None, title_snake, entry["snake"]).ratio() if title_snake else 0.0
    seq_collapsed = (
        SequenceMatcher(None, title_collapsed, entry["collapsed"]).ratio()
        if title_collapsed and entry["collapsed"]
        else 0.0
    )

    agree_bonus = 0.0
    if names_agree(title_snake, entry["snake"]):
        agree_bonus = 1.0
    elif title_collapsed and entry["collapsed"]:
        if title_collapsed in entry["collapsed"] or entry["collapsed"] in title_collapsed:
            agree_bonus = 0.85

    return max(
        token_score,
        seq_snake,
        seq_collapsed,
        agree_bonus,
        0.35 * token_score + 0.35 * max(seq_snake, seq_collapsed) + 0.3 * agree_bonus,
    )


def closest_pdf_matches(
    title: str, index: list[dict], top_n: int = 3, min_token: bool = True
) -> list[tuple[str, str, float]]:
    title_toks = tokenize(title_core(title))
    candidates = index
    if min_token and title_toks:
        candidates = [
            e
            for e in index
            if e["tokens"] & title_toks
            or any(w in e["collapsed"] for w in title_toks if len(w) >= 5)
        ]
        if not candidates:
            candidates = index

    scored: list[tuple[str, str, float]] = []
    for entry in candidates:
        s = score_pair(title, entry)
        if s <= 0.05:
            continue
        scored.append((entry["rel"], entry["fn"], s))
    scored.sort(key=lambda x: -x[2])
    return scored[:top_n]


def best_pdf_match(title: str, index: list[dict]) -> tuple[str | None, float]:
    hits = closest_pdf_matches(title, index, top_n=1, min_token=True)
    if not hits:
        return None, 0.0
    rel, _fn, score = hits[0]
    return rel, score


def main() -> int:
    purchases_path = sys.argv[1] if len(sys.argv) > 1 else os.path.expanduser("~/Downloads/purchases.json")
    root = os.environ.get("PATTERN_LIBRARY_ROOT", DEFAULT_ROOT)
    catalog = os.path.join(root, "_catalog")
    os.makedirs(catalog, exist_ok=True)

    items = load_purchases(purchases_path)
    pdfs = walk_pdfs(root)
    display_names = load_manifest_names(root)
    pdf_index = build_pdf_index(pdfs, display_names)

    excluded: list[tuple[str, str, str]] = []
    kept: list[dict] = []
    for it in items:
        title = it.get("Title") or ""
        desc = it.get("Description") or ""
        reason = exclude_reason(title, desc)
        if reason:
            excluded.append((title, reason, it.get("Paid date") or ""))
        else:
            kept.append(it)

    rows: list[dict] = []
    whole_shop = 0
    matched = 0
    weak = 0
    unmatched = 0

    for it in kept:
        title = it.get("Title") or ""
        desc = it.get("Description") or ""
        if is_whole_shop(title, desc):
            whole_shop += 1
            status = "whole_shop_bundle"
            match_path = None
            score = 0.0
        else:
            match_path, score = best_pdf_match(title, pdf_index)
            if score >= 0.45:
                status = "matched"
                matched += 1
            elif score >= 0.28:
                status = "possible"
                weak += 1
            else:
                status = "not_found"
                unmatched += 1

        closest: list[dict] = []
        if status == "not_found":
            for rel, fn, s in closest_pdf_matches(title, pdf_index, top_n=3, min_token=True):
                closest.append({"path": rel, "file": fn, "score": round(s, 3)})
            if closest and closest[0]["score"] >= 0.28:
                status = "close_match"
                unmatched -= 1
                weak += 1

        rows.append(
            {
                "title": title,
                "titleCore": title_core(title),
                "paid": it.get("Paid date") or "",
                "price": it.get("Price") or "",
                "status": status,
                "match_score": round(score, 2),
                "match_path": match_path or "",
                "closest_matches": closest,
                "url": it.get("url") or "",
            }
        )

    ts = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    out_json = os.path.join(catalog, "etsy-purchase-audit.json")
    with open(out_json, "w", encoding="utf-8") as f:
        json.dump(
            {
                "generatedAt": ts,
                "purchasesPath": purchases_path,
                "libraryRoot": root,
                "totalPurchases": len(items),
                "excluded": len(excluded),
                "keptHandEmbroidery": len(kept),
                "pdfCountOnDisk": len(pdfs),
                "summary": {
                    "matched": matched,
                    "possible": weak,
                    "not_found": unmatched,
                    "whole_shop_bundle": whole_shop,
                },
                "rows": rows,
                "excludedSample": excluded[:50],
            },
            f,
            indent=2,
        )

    md_path = os.path.join(catalog, "ETSY-PURCHASE-AUDIT.md")
    excl_counts: dict[str, int] = {}
    for _, r, _ in excluded:
        excl_counts[r] = excl_counts.get(r, 0) + 1

    not_found_rows = [r for r in rows if r["status"] == "not_found"]
    close_rows = [r for r in rows if r["status"] == "close_match"]
    possible_rows = [r for r in rows if r["status"] == "possible"]
    ws_rows = [r for r in rows if r["status"] == "whole_shop_bundle"]

    close_csv = os.path.join(catalog, "ETSY-PURCHASE-CLOSE-MATCHES.csv")
    with open(close_csv, "w", encoding="utf-8", newline="") as cf:
        w = csv.writer(cf)
        w.writerow(
            [
                "paid",
                "title",
                "title_core",
                "best_score",
                "match1_path",
                "match1_score",
                "match2_path",
                "match2_score",
                "match3_path",
                "match3_score",
            ]
        )
        for r in not_found_rows + close_rows:
            cm = r.get("closest_matches") or []
            if not cm and r.get("match_path"):
                cm = [{"path": r["match_path"], "score": r["match_score"]}]
            if not cm:
                continue
            pad = cm + [{}] * (3 - len(cm))
            w.writerow(
                [
                    r["paid"],
                    r["title"][:200],
                    r.get("titleCore", ""),
                    r["match_score"],
                    pad[0].get("path", ""),
                    pad[0].get("score", ""),
                    pad[1].get("path", ""),
                    pad[1].get("score", ""),
                    pad[2].get("path", ""),
                    pad[2].get("score", ""),
                ]
            )

    with open(md_path, "w", encoding="utf-8") as f:
        f.write("# Etsy purchase audit (hand embroidery)\n\n")
        f.write(f"Generated: {ts}\n\n")
        f.write(f"Source: `{purchases_path}`\n\n")
        f.write("## Summary\n\n")
        f.write(f"| Metric | Count |\n|--------|------:|\n")
        f.write(f"| Total in export | {len(items)} |\n")
        f.write(f"| Excluded (machine / non-embroidery) | {len(excluded)} |\n")
        f.write(f"| Kept for hand-embroidery check | {len(kept)} |\n")
        f.write(f"| PDFs on disk (library) | {len(pdfs)} |\n")
        f.write(f"| Matched (title ↔ filename) | {matched} |\n")
        f.write(f"| Possible match (review) | {weak} |\n")
        f.write(f"| Not found | {unmatched} |\n")
        f.write(f"| Close match (fuzzy) | {len(close_rows)} |\n")
        f.write(f"| Whole-shop bundle lines | {whole_shop} |\n\n")
        f.write("### Excluded by reason\n\n")
        for reason, n in sorted(excl_counts.items(), key=lambda x: -x[1]):
            f.write(f"- **{reason}**: {n}\n")
        f.write("\n## Whole-shop purchases (verify via link PDFs, not title match)\n\n")
        for r in ws_rows:
            f.write(f"- {r['title'][:120]}… ({r['paid']})\n" if len(r["title"]) > 120 else f"- {r['title']} ({r['paid']})\n")
        f.write("\n## Close matches (fuzzy — likely same pattern, different filename)\n\n")
        for r in close_rows[:60]:
            cm = r["closest_matches"][0]
            f.write(
                f"- **{r['paid']}** ({cm['score']}) {r['title'][:70]}… → `{cm['path']}`\n"
                if len(r["title"]) > 70
                else f"- **{r['paid']}** ({cm['score']}) {r['title']} → `{cm['path']}`\n"
            )
        f.write("\n## Still not found — review these\n\n")
        for r in not_found_rows[:60]:
            cm = r.get("closest_matches") or []
            hint = ""
            if cm:
                hint = f" _(best guess {cm[0]['score']}: `{cm[0]['path']}`)_"
            f.write(f"- **{r['paid']}** — {r['title'][:90]}{hint}\n")
        if len(not_found_rows) > 60:
            f.write(
                f"\n… and {len(not_found_rows) - 60} more (see `ETSY-PURCHASE-CLOSE-MATCHES.csv`).\n"
            )
        f.write("\n## Possible matches (weak title match)\n\n")
        for r in possible_rows[:40]:
            f.write(f"- ({r['match_score']}) {r['title'][:80]} → `{r['match_path']}`\n")

    # Copy source for reproducibility
    dest_purchases = os.path.join(catalog, "etsy-purchases.json")
    if os.path.abspath(purchases_path) != os.path.abspath(dest_purchases):
        with open(purchases_path, "rb") as src, open(dest_purchases, "wb") as dst:
            dst.write(src.read())

    print(f"Total purchases: {len(items)}")
    print(f"Excluded: {len(excluded)}; kept: {len(kept)}")
    print(
        f"Matched: {matched}; possible/close: {weak}; not_found: {unmatched}; "
        f"whole_shop: {whole_shop}; close_match: {len(close_rows)}"
    )
    print(f"Wrote {md_path}")
    print(f"Wrote {out_json}")
    print(f"Wrote {close_csv}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
