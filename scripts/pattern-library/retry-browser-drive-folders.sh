#!/bin/bash
# Retry gdown for wholeshop-download-log.json browser_required entries (no per-folder timeout).
set -euo pipefail
ROOT="/Users/cyndyp/Library/CloudStorage/GoogleDrive-capederson73@gmail.com/My Drive/etsy purchases"
LOG="$ROOT/_catalog/wholeshop-download-log.json"
LINKS="$ROOT/_catalog/wholeshop-links.json"

export ROOT LOG LINKS
python3 <<'PY'
import json, os, subprocess

root = os.environ["ROOT"]
log = json.load(open(os.path.join(root, "_catalog/wholeshop-download-log.json")))
shops = {s["sourcePdf"]: s for s in json.load(open(os.path.join(root, "_catalog/wholeshop-links.json")))["shops"]}

for r in log["results"]:
    if r.get("status") != "browser_required":
        continue
    pdf = r["sourcePdf"]
    url = r["browserUrl"]
    shop = shops.get(pdf)
    if not shop:
        continue
    dest = os.path.join(root, shop["downloadDir"])
    os.makedirs(dest, exist_ok=True)
    print(f"\n========== {pdf} ==========", flush=True)
    p = subprocess.run(
        ["python3", "-m", "gdown", "--folder", url, "-O", dest],
        text=True,
    )
    print(f"exit {p.returncode}", flush=True)
PY
