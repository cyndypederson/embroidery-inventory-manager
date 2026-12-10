#!/usr/bin/env node
/**
 * Fetch Keera / Flippin' Happy sales emails via IMAP, match consignment inventory, optionally mark sold.
 *
 * Dry-run (default): EMAIL_SALES_DRY_RUN unset/true, or run without --apply
 * Live apply: EMAIL_SALES_DRY_RUN=false node scripts/poll-shop-sales-email.js --apply
 *
 * Schedule (macOS): npm run sales:email-poll:install-launchd
 */
'use strict';

require('dotenv').config();
const { MongoClient } = require('mongodb');
const { pollKeeraSales } = require('../lib/email-sales/poll');
const { isImapConfigured, isDryRun } = require('../lib/email-sales/config');

function printSummary(result) {
    if (result.skipped) {
        console.log('Skipped:', result.reason);
        return;
    }
    console.log(`Mailbox: ${result.mailbox} via ${result.host}`);
    console.log(`Emails: ${result.subjects?.length || 0} | dryRun: ${result.dryRun}`);
    const s = result.comparison?.summary;
    if (s) {
        console.log(
            `Lines: ${s.lines} | would mark sold: ${s.unique_match} | already sold: ${s.already_sold} | ambiguous: ${s.ambiguous} | no match: ${s.no_match}`
        );
    }
    if (result.applyResult) {
        console.log(`Applied: ${result.applyResult.applied} item(s)`);
    }
    const rows = result.comparison?.rows || [];
    const actionable = rows.filter(r => r.outcome === 'unique_match' || r.outcome === 'ambiguous');
    if (actionable.length) {
        console.log('\nReview:');
        actionable.slice(0, 25).forEach(row => {
            console.log(`  [${row.outcome}] ${row.description} $${row.price} → ${row.websiteItem || row.reason}`);
        });
        if (actionable.length > 25) console.log(`  … +${actionable.length - 25} more`);
    }
}

async function main() {
    const applyFlag = process.argv.includes('--apply');

    if (!isImapConfigured()) {
        console.error('IMAP not configured. Set IMAP_USER and IMAP_PASSWORD in .env');
        process.exit(1);
    }

    if (applyFlag && isDryRun()) {
        console.error('Refusing to apply while EMAIL_SALES_DRY_RUN is not false. Set EMAIL_SALES_DRY_RUN=false for live runs.');
        process.exit(1);
    }

    const limit = Number(process.env.EMAIL_SALES_POLL_LIMIT || 60);
    const dryRun = applyFlag ? false : true;

    const uri = process.env.MONGODB_URI;
    if (!uri) {
        console.error('MONGODB_URI is required');
        process.exit(1);
    }

    const client = new MongoClient(uri);
    try {
        await client.connect();
        const db = client.db(process.env.DB_NAME || 'embroidery_inventory');
        const result = await pollKeeraSales(db, { limit, dryRun, mongoClient: client });
        printSummary(result);
        if (!result.skipped && applyFlag && result.applyResult?.applied > 0) {
            console.log('\nOK — inventory updated in MongoDB. Refresh the app to see changes.');
        }

    } catch (err) {
        console.error('Shop sales email poll failed:', err.message);
        process.exitCode = 1;
    } finally {
        try {
            await client.close();
        } catch (_) { /* ignore */ }
    }
}

main();