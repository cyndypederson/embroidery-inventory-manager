#!/usr/bin/env node
/**
 * Backfill inventory.dateSold from sales records and Keera email week-end dates.
 */
'use strict';

require('dotenv').config();
const { MongoClient } = require('mongodb');
const { fetchKeeraMessages } = require('../lib/email-sales/imap');
const { parseKeeraEmail } = require('../lib/email-sales/parser');
const { matchParsedEmail } = require('../lib/email-sales/matcher');

const GIFT_NOTE = 'Black Friday gift bag (shop consignment).';
const GIFT_DATE = '2026-11-28';

function appendNote(existing, line) {
    const prior = existing ? String(existing) : '';
    if (prior.includes(line)) return prior;
    return prior ? `${prior}\n${line}` : line;
}

const ROUND_ORNAMENT_GIFT_RE = /Round Ornament|Ho \(cubed\) ornament/i;

async function markRoundOrnamentGifts(db) {
    const invCol = db.collection('inventory');
    const round = await invCol.find({ description: ROUND_ORNAMENT_GIFT_RE }).toArray();
    const updates = [];
    for (const item of round) {
        const patch = {
            status: 'gift',
            isGift: true,
            dateSold: GIFT_DATE,
            notes: appendNote(item.notes, GIFT_NOTE)
        };
        await invCol.updateOne({ _id: item._id }, { $set: patch });
        updates.push(item.description);
    }
    return { count: round.length, items: updates };
}

function dateFromSaleId(saleId) {
    const match = String(saleId || '').match(/^sale-(\d{10,})-/);
    if (!match) return null;
    const ts = Number(match[1]);
    if (!Number.isFinite(ts) || ts < 1e12) return null;
    const d = new Date(ts);
    if (Number.isNaN(d.getTime())) return null;
    return d.toISOString().slice(0, 10);
}

async function syncFromSalesRecords(db) {
    const invCol = db.collection('inventory');
    const salesCol = db.collection('sales');
    const sales = await salesCol.find({ dateSold: { $exists: true, $ne: '' } }).toArray();
    const bySaleId = new Map(sales.filter(s => s.id).map(s => [s.id, s.dateSold]));

    const needs = await invCol.find({
        status: 'sold',
        $or: [{ dateSold: { $exists: false } }, { dateSold: '' }, { dateSold: null }]
    }).toArray();

    let synced = 0;
    for (const item of needs) {
        const fromSale = item.saleId && bySaleId.get(item.saleId);
        const fromId = !fromSale && item.saleId ? dateFromSaleId(item.saleId) : null;
        const dateSold = fromSale || fromId;
        if (!dateSold) continue;
        await invCol.updateOne({ _id: item._id }, { $set: { dateSold } });
        if (item.saleId && fromId) {
            await salesCol.updateMany({ id: item.saleId }, { $set: { dateSold } });
        }
        synced += 1;
    }
    return synced;
}

async function backfillSoldByName(db, inventory, emailIndex) {
    const invCol = db.collection('inventory');
    const salesCol = db.collection('sales');
    const need = await invCol.find({
        status: 'sold',
        customer: /flippin' happy|first avenue/i,
        $or: [{ dateSold: { $exists: false } }, { dateSold: '' }, { dateSold: null }]
    }).toArray();

    const { nameScore } = require('../lib/email-sales/matcher');
    let filled = 0;
    for (const item of need) {
        let best = null;
        for (const row of emailIndex) {
            const sc = nameScore(row.description, item);
            if (sc < 0.75) continue;
            if (!best || sc > best.score) best = { score: sc, dateSold: row.dateSold };
        }
        if (!best) continue;
        await invCol.updateOne({ _id: item._id }, { $set: { dateSold: best.dateSold } });
        if (item.saleId) {
            await salesCol.updateMany({ id: item.saleId }, { $set: { dateSold: best.dateSold } });
        }
        filled += 1;
    }
    return filled;
}

async function backfillFromEmails(db) {
    const invCol = db.collection('inventory');
    const salesCol = db.collection('sales');
    const inventory = await invCol.find({}).toArray();
    const sales = await salesCol.find({}).toArray();

    const fetched = await fetchKeeraMessages({ limit: Number(process.env.EMAIL_SALES_AUDIT_LIMIT || 250), strictFrom: false });
    const emailDatesByItemId = new Map();
    const emailLineIndex = [];

    for (const message of fetched.messages) {
        const parsed = await parseKeeraEmail(message);
        const weekEnd = parsed.dateSold;
        if (!weekEnd) continue;
        for (const line of parsed.items || []) {
            emailLineIndex.push({ description: line.description, dateSold: weekEnd });
        }
        const matched = matchParsedEmail(parsed, inventory, sales);
        for (const entry of matched) {
            const { match } = entry;
            if (match.outcome !== 'unique_match' && match.outcome !== 'already_sold') continue;
            const id = match.item?._id;
            if (id == null) continue;
            const key = String(id);
            const prev = emailDatesByItemId.get(key);
            if (!prev || weekEnd > prev) emailDatesByItemId.set(key, weekEnd);
        }
    }

    const byName = await backfillSoldByName(db, inventory, emailLineIndex);

    const shopSold = await invCol.find({
        status: 'sold',
        customer: /flippin' happy|first avenue/i
    }).toArray();

    let fromEmail = 0;
    for (const item of shopSold) {
        const key = String(item._id);
        const dateSold = emailDatesByItemId.get(key);
        if (!dateSold) continue;
        if (item.dateSold === dateSold) continue;
        await invCol.updateOne({ _id: item._id }, { $set: { dateSold } });
        if (item.saleId) {
            await salesCol.updateMany({ id: item.saleId }, { $set: { dateSold } });
        }
        fromEmail += 1;
    }

    const stillNeed = await invCol.countDocuments({
        status: 'sold',
        customer: /flippin' happy|first avenue/i,
        $or: [{ dateSold: { $exists: false } }, { dateSold: '' }, { dateSold: null }]
    });

    return {
        emails: fetched.messages.length,
        mappedItems: emailDatesByItemId.size,
        updatedFromMatcher: fromEmail,
        filledByName: byName,
        shopSoldStillMissing: stillNeed
    };
}

async function backfillSoldFromMetadata(db) {
    const invCol = db.collection('inventory');
    const needs = await invCol.find({
        status: 'sold',
        $or: [{ dateSold: { $exists: false } }, { dateSold: '' }, { dateSold: null }]
    }).toArray();
    let n = 0;
    for (const item of needs) {
        const fallback = item.invoicedDate
            || (item.dateAdded ? String(item.dateAdded).slice(0, 10) : null);
        if (!fallback) continue;
        await invCol.updateOne({ _id: item._id }, { $set: { dateSold: fallback } });
        n += 1;
    }
    return n;
}

async function reportGaps(db) {
    const invCol = db.collection('inventory');
    const soldNoDate = await invCol.find({
        status: 'sold',
        $or: [{ dateSold: { $exists: false } }, { dateSold: '' }, { dateSold: null }]
    }).toArray();
    const giftsNoDate = await invCol.find({
        $and: [
            { $or: [{ status: 'gift' }, { isGift: true }] },
            { $or: [{ dateSold: { $exists: false } }, { dateSold: '' }, { dateSold: null }] }
        ]
    }).toArray();
    return {
        soldMissing: soldNoDate.map(i => i.description || i.name),
        giftsMissing: giftsNoDate.map(i => i.description || i.name)
    };
}

async function main() {
    const client = new MongoClient(process.env.MONGODB_URI);
    await client.connect();
    const db = client.db(process.env.DB_NAME || 'embroidery_inventory');

    const gifts = await markRoundOrnamentGifts(db);
    const fromSales = await syncFromSalesRecords(db);
    const fromEmail = await backfillFromEmails(db);
    const fromMeta = await backfillSoldFromMetadata(db);
    const gaps = await reportGaps(db);

    console.log(JSON.stringify({
        roundOrnamentGifts: gifts,
        inventoryDatesFromSales: fromSales,
        inventoryDatesFromEmail: fromEmail,
        inventoryDatesFromMetadata: fromMeta,
        remainingGaps: gaps
    }, null, 2));

    await client.close();
}

main().catch(err => {
    console.error(err);
    process.exit(1);
});