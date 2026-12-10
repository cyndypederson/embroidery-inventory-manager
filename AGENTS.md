# Embroidery Inventory Manager

This is a private StitchCraft inventory app. Express serves the desktop interface from `index.html`, `styles.css`, and `script.js`. The separate phone app lives under `m/`. MongoDB Atlas stores records, and Vercel hosts the live app. See `agent.md` for project behavior, local setup, and historical notes.

## Local development

- Run `npm start` and open the app over HTTP. Express binds to loopback by default. The usual local port is 3002, set in `.env`. Restart the local Express server after editing routes.
- Keep credentials in local and hosting environment settings. Check the configured database before running a test that creates, edits, or deletes records. The local app can point to the same database as the hosted app.
- Use `npm run test:ci` for offline logic and syntax checks. Verify desktop and responsive changes with `npm run test:smoke:isolated` and phone changes with `npm run test:mobile-m`. Both use an in-memory fixture. Run `npm run test:sync:integration` only with `SYNC_TEST_MONGO_PORT` set to a disposable local replica set.
- Keep diffs focused. Commit or push only when the user explicitly asks in the current message.

## Data and business rules

- Use the authenticated `/api/snapshot` flow for loading and saving the desktop app. Preserve the legacy collection routes for compatibility.
- For revision-based sync, check `sync-client.js`, `GET /api/sync-status`, and `POST /api/sync/patch`. Preserve the reload prompt when an update returns a revision conflict. Use `npm run test:sync` for changes to the patch logic.
- Keep the 10% shop consignment commission consistent between `lib/shop-commission.js` and `SHOP_VENDOR_AUTO_COMMISSION_PERCENT` in `script.js`. Run `npm run test:commission` after changing commission logic.
- Check `agent.md` before running shop-email or pattern-library scripts. Apply commands can change sales records or move files in the Google Drive pattern library. Use the relevant preview or dry run when inspecting changes.

## Desktop and responsive frontend

- For price tags, jewelry cards, and sales signs, start with `buildPriceTagCellHTML`, the modal markup in `index.html`, and `.price-tag` styles.
- For tabs and card views, look for `switchTab`, the relevant card loader, and `data-tab` buttons. For persistence, look for `loadDataFromAPI` and `saveDataToAPI`. For shop reports, start with `getShopReportCommissionPercent` and the monthly statement code. For login, check the Express session and the login modal.
- Keep the responsive desktop breakpoint at 768px in CSS and JavaScript. Load only the appropriate view when switching tabs and refresh it when crossing the breakpoint. Keep 16px inputs, full-screen modals, and bottom navigation on the narrow layout. Verify at widths of 375px and 768px.
