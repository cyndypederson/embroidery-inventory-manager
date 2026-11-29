#!/bin/bash
# Install weekly macOS launchd job. Requires EMAIL_SALES_DRY_RUN=false in .env for --apply.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
NODE="$(command -v node)"
PLIST_SRC="$ROOT/scripts/com.cyndyp.shop-sales-email.plist.template"
PLIST_DST="$HOME/Library/LaunchAgents/com.cyndyp.shop-sales-email.plist"
mkdir -p "$ROOT/logs"
sed -e "s|__PROJECT_ROOT__|$ROOT|g" -e "s|/usr/local/bin/node|$NODE|g" "$PLIST_SRC" > "$PLIST_DST"
launchctl unload "$PLIST_DST" 2>/dev/null || true
launchctl load "$PLIST_DST"
echo "Loaded $PLIST_DST (Mondays 8:00 AM). Logs: $ROOT/logs/shop-sales-email.log"
echo "Ensure .env has IMAP_* and EMAIL_SALES_DRY_RUN=false before the first apply run."