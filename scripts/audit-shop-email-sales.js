#!/usr/bin/env node
/**
 * Full inbox scan: Keera / Flippin' / First Avenue emails vs consignment inventory.
 * Lists items that appear sold on statements but are still not sold in MongoDB.
 */
'use strict';

require('dotenv').config();
const fs = require('fs');
const path = require('path');
const { MongoClient } = require('mongodb');
const { fetchKeeraMessages } = require('../lib/email-sales/imap');
const { parseKeeraEmail } = require('../lib/email-sales/parser');
const { matchParsedEmail } = require('../lib/email-sales/matcher');

const LIMIT = Number(process.env.EMAIL_SALES_AUDIT_LIMIT || 200);

function registerFromLine(line) {
    const total = parseFloat(line.total);
    const price = parseFloat(line.price);
    if (Number.isFinite(total) && total > 0) return total;
    return Number.isFinite(price) ? price : 0;
}

function baseRow(message, parsed, line, match) {
    const reg = registerFromLine(line);
    return {
        subject: message.subject,
        emailDate: parsed.dateSold || message.date,
        description: line.description,
        qty: line.originalQty || line.qty,
        unitIndex: line.unitIndex,
        listPrice: line.price,
        register: reg,
        outcome: match.outcome,
        matchReason: match.reason || '',
        inventory: match.item?.description || match.item?.name || '',
        status: match.item?.status || '',
        tagPrice: match.item?.price ?? '',
        floorCountAtTag: match.floorCountAtTag
    };
}

async function main() {
    const client = new MongoClient(process.env.MONGODB_URI);
    await client.connect();
    const db = client.db(process.env.DB_NAME || 'embroidery_inventory');
    const inv = await db.collection('inventory').find({}).toArray();
    const sales = await db.collection('sales').find({}).toArray();

    const fetched = await fetchKeeraMessages({ limit: LIMIT, strictFrom: false });
    const needAction = [];
    const ambiguous = [];
    const noMatch = [];
    const alreadyOk = [];
    const genericResolved = [];

    for (const message of fetched.messages) {
        const parsed = await parseKeeraEmail(message);
        const matched = matchParsedEmail(parsed, inv, sales);
        for (const entry of matched) {
            const { line, match } = entry;
            const reg = registerFromLine(line);
            if (!reg || reg <= 0) continue;
            const row = baseRow(message, parsed, line, match);

            if (match.outcome === 'unique_match') {
                needAction.push(row);
                if (match.reason === 'generic-tag-single-floor') {
                    genericResolved.push(row);
                }
            } else if (match.outcome === 'ambiguous') {
                ambiguous.push({
                    ...row,
                    candidates: (match.candidates || []).map(c => c.description || c.name)
                });
            } else if (match.outcome === 'no_match') {
                noMatch.push(row);
            } else if (match.outcome === 'already_sold') {
                alreadyOk.push(row);
            }
        }
    }

    const needStillCompleted = needAction.filter(r => r.status && r.status !== 'sold');
    const byId = new Map();
    for (const row of needStillCompleted) {
        const key = row.inventory || row.description;
        const prev = byId.get(key);
        if (!prev || String(row.emailDate) > String(prev.emailDate)) byId.set(key, row);
    }
    const uniqueNeed = [...byId.values()].sort((a, b) => String(a.emailDate).localeCompare(String(b.emailDate)));

    const ambiguousOpen = ambiguous.filter(r =>
        (r.candidates || []).some(name => {
            const item = inv.find(i => (i.description || i.name) === name);
            return item && item.status === 'completed' && !item.isGift;
        })
    );

    console.log(`Scanned ${fetched.messages.length} emails from ${fetched.mailbox}`);
    console.log(`Lines OK (already sold): ${alreadyOk.length}`);
    console.log(`NOT SOLD in app — mark sold: ${uniqueNeed.length} (generic single-on-floor: ${genericResolved.length})`);
    console.log(`AMBIGUOUS — still need you: ${ambiguousOpen.length} (all ambiguous lines: ${ambiguous.length})`);
    console.log(`No inventory match: ${noMatch.length}`);
    console.log('');

    if (uniqueNeed.length) {
        console.log('=== MARK AS SOLD (email register amount) ===');
        uniqueNeed.forEach((r, i) => {
            const tag = r.matchReason === 'generic-tag-single-floor' ? ' [generic ORNAMENT / lone card at tag]' : '';
            console.log(`${i + 1}. ${r.inventory}${tag}`);
            console.log(`   Email: ${r.description} | register $${r.register} (tag $${r.listPrice}) | ${r.emailDate} | ${r.subject}`);
        });
    }

    if (ambiguousOpen.length) {
        console.log('\n=== AMBIGUOUS — pick which card (generic shop label or multiple on floor) ===');
        ambiguousOpen.forEach(r => {
            const floorNote = r.floorCountAtTag ? ` | ${r.floorCountAtTag} still on floor at this tag` : '';
            console.log(`- ${r.description} $${r.register} (${r.emailDate})${floorNote}`);
            console.log(`  → ${r.candidates.join(' | ')}`);
        });
    } else if (ambiguous.length) {
        console.log('\n=== AMBIGUOUS (historical — sold down; no completed cards left to assign) ===');
        console.log(`  ${ambiguous.length} line(s) — see JSON for details`);
    }

    const outPath = path.join(__dirname, '..', 'data', 'shop-email-audit-latest.json');
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, JSON.stringify({
        scannedAt: new Date().toISOString(),
        emailCount: fetched.messages.length,
        needMarkSold: uniqueNeed,
        genericSingleFloor: genericResolved,
        ambiguousOpen,
        ambiguous,
        noMatchSample: noMatch.slice(0, 50)
    }, null, 2));
    console.log(`\nFull report: ${outPath}`);

    await client.close();
}

main().catch(err => {
    console.error(err);
    process.exit(1);
});