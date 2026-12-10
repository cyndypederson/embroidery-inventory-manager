# Agent / Project memory

Start with [AGENTS.md](AGENTS.md) for project instructions. This handbook documents project behavior and historical context.

## Project
- **Name:** CyndyP StitchCraft Inventory (Embroidery Inventory Manager)
- **Stack:** Node/Express, MongoDB Atlas, static frontend (HTML/CSS/JS)
- **Repo:** https://github.com/cyndypederson/embroidery-inventory-manager
- **Local:** http://localhost:3002 (from `.env` PORT=3002)
- **Live:** Vercel (e.g. embroidery-inventory-manager.vercel.app)

## Run locally
```bash
cd /Users/cyndyp/Desktop/Projects/Embroidery
node server.js
```
- Follow the verification commands in [AGENTS.md](AGENTS.md). Keep mutable tests on synthetic or isolated databases.
- Requires `.env` with `MONGODB_URI` (and optional `PORT=3002`, `DB_NAME`).
- Open **http://localhost:3002** in the browser (not file://).

## Data & persistence
- **Primary store:** MongoDB Atlas. Collections: inventory, customers, sales, invoices, sessions.
- **Client save path:** Authenticated `GET/POST /api/snapshot` (snapshot writes require a base revision and a MongoDB transaction). Legacy per-collection `/api/inventory` etc. remain for compatibility but are deprecated.
- **Auth:** `ADMIN_USERNAME` / `ADMIN_PASSWORD` in env (Vercel + local `.env`). No default password in `server.js`.
- **LocalStorage keys:** Prefixed by tenant id (`embroidery_inventory`, etc.) with migration from legacy `embroideryInventory` keys.
- **data/*.json:** Local seed and backup files. The Express asset router and Vercel configuration omit them.
- **Database targets:** Keep development and production targets separate for mutable verification. The offline and fixture suites do not read database credentials.

## Backups
- **backups/pre-fix-YYYYMMDD_HHMMSS/:** Timestamped backups of script.js, index.html, server.js, styles.css, vercel.json, data/. May include `*_from_api.json` snapshots of current DB.
- **backups/auto_backup_*/:** Auto-backups (e.g. from Nov 2025) with inventory, customers, sales, ideas, patterns.
- To restore from a backup: copy files from the backup folder back to project root; if needed, copy `*_from_api.json` to `data/` as `inventory.json` etc. and run Restore from data files.

## Important code / behavior
- **Price tags:** Customer name on tag only when customer is a **vendor** (`requiresVendorNumber` checked). Print layout: 3 columns × 2.5in, 8in total width; cut lines are dashed border on each tag (`.price-tag::after` in print CSS).
- **loadSalesTable():** If `salesTableBody` doesn’t exist (page uses cards), it calls `loadSalesCards()` and returns to avoid null innerHTML error.
- **Form handlers:** Must exist before init: handleAddCustomer, handleEditCustomer, handleAddSale, handleEditSale, handleAddPhoto, handleAddIdea, populateCustomerSelect, setupPhotoPreviews, updateLocationFilters, updateCustomerFilters, showLoadingSpinner, hideLoadingSpinner.
- **saveData():** Global save to API; only runs after first successful load (`window.__dataLoadedOnce`).

## Shop sales email (Keera / IMAP)
- **Full audit (mark sold + ambiguous):** `npm run sales:email-audit` → `data/shop-email-audit-latest.json`  
  Generic register lines (`ORNAMENT`, `3" ORNAMENT`, etc.): auto-match when **exactly one** consignment card is still **Completed** at that tag price.
- **Poll script:** `npm run sales:email-poll` (dry-run) · `EMAIL_SALES_DRY_RUN=false npm run sales:email-poll:apply`
- **Weekly auto (Mac):** `npm run sales:email-poll:install-launchd` — needs `.env` IMAP_* and `EMAIL_SALES_DRY_RUN=false` for apply
- Matches **Flippin' Happy** and **First Avenue** consignment customers (`lib/email-sales/config.js`)
- Vercel cannot run IMAP; schedule on your Mac only. Manual paste: Reports → Import shop statement

## Shop commission
- **10%** for shop consignment customers. Node: `lib/shop-commission.js`. Browser: `SHOP_VENDOR_AUTO_COMMISSION_PERCENT` in `script.js`.
- Run `npm run test:commission` after changing rates.

## Mobile app (`/m`) + live sync

- **Phone app:** [https://…/m/](https://embroidery-inventory-manager.vercel.app/m/) — PWA (`m/manifest.json`), not the responsive desktop UI.
- **Sync:** `meta.revision` on `GET /api/snapshot`; `GET /api/sync-status`; `POST /api/sync/patch` with `baseRevision` + `changes[]` (`upsert` / `delete` per doc). **409** = conflict → reload banner.
- **Clients:** [sync-client.js](sync-client.js) (`window.StitchSync`) polls every **5s** when the tab is visible. Desktop uses patch saves for mark-sold / edit completed when possible.
- **Tests:** `npm run test:sync`, `npm run test:mobile-m`. See [TESTING.md](TESTING.md) for the isolated MongoDB check.

## Mobile layout (legacy responsive desktop)
- **Breakpoint:** CSS and `isMobile()` / `isMobileLayout()` both use **768px** (`matchMedia('(max-width: 768px)')`). Do not reintroduce UA-only or 480px detection.
- **Views:** ≤768px shows **mobile card grids**; desktop shows tables/cards. Resize crossing 768px calls `synchronizeViews()`.
- **Phone nav:** ≤768px uses a **fixed bottom tab bar** (Projects, Floor, WIP, Sales, More); top tab row is hidden. “More” opens Inventory, Customers, Reports, Data.
- **Verify:** `npm run test:smoke:isolated` (375px, 768px and 769px). Manual: DevTools phone + real device on **http://localhost:3002**.
- **PWA:** `manifest.json` linked from `index.html` for home-screen install.

## Gotchas
- Open app at http://localhost:3002; opening index.html as file:// will break API calls.
- After changing server.js or routes, restart the server for changes to apply.
- If “nothing shows”: ensure server is running, MongoDB connected, and do a hard refresh (Cmd+Shift+R); use Restore from data files if DB is empty.

## One-off scripts (project root)
- **add-kathy-pracht-invoice.js:** Added 10 invoice items as projects for Kathy Pracht; can be deleted or kept for reference.
