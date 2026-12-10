'use strict';

const { createHash } = require('node:crypto');
const { ObjectId } = require('mongodb');
const { isDryRun, isImapConfigured } = require('./config');
const { fetchKeeraMessages } = require('./imap');
const { compareMessages } = require('./compare');
const { bumpSyncRevision } = require('../sync/meta');
const { syncTransaction } = require('../sync/transaction');
const { buildSaleFromItem, inventorySoldPatch } = require('./sale-builder');

async function loadShopData(database) {
    const [inventory, sales] = await Promise.all(['inventory', 'sales'].map(
        name => database.collection(name).find({}).toArray()
    ));
    return { inventory, sales };
}

async function applyUniqueMatches(database, comparison, options = {}) {
    if (isDryRun() || options.dryRun !== false) {
        return { applied: 0, dryRun: true };
    }

    let applied = 0;
    for (const row of comparison.rows) {
        if (row.outcome !== 'unique_match' || !row.candidates?.[0]?._id) continue;
        const id = row.candidates[0]._id;
        const didApply = await syncTransaction(options.mongoClient, async session => {
            const inventory = database.collection('inventory');
            const sales = database.collection('sales');
            const item = await inventory.findOne({
                _id: typeof id === 'string' && ObjectId.isValid(id) ? new ObjectId(id) : id
            }, { session });
            if (!item || item.status === 'sold' || item.isGift) return false;

            const sale = buildSaleFromItem(item, {
                dateSold: row.emailDateSold,
                commissionPercent: row.wouldSale?.commission,
                registerAmount: row.registerAmount,
                messageId: row.messageId,
                kind: row.kind
            });
            const identity = JSON.stringify([String(item._id), sale.dateSold]);
            sale.id = item.saleId || `shop-email-${createHash('sha256').update(identity).digest('hex')}`;
            if (await sales.findOne({ id: sale.id }, { session })) return false;

            const patch = inventorySoldPatch(item, sale, sale.dateSold);
            await inventory.updateOne({ _id: item._id }, { $set: patch }, { session });
            await sales.insertOne(sale, { session });
            await bumpSyncRevision(database, session);
            return true;
        });
        if (didApply) applied += 1;
    }
    return { applied, dryRun: false };
}

async function pollKeeraSales(database, options = {}) {
    if (!isImapConfigured()) {
        return { skipped: true, reason: 'IMAP is not configured' };
    }

    const fetched = await fetchKeeraMessages({
        limit: options.limit || 40,
        mailbox: options.mailbox
    });
    const { inventory, sales } = await loadShopData(database);
    const comparison = await compareMessages(fetched.messages, inventory, sales);
    const applyResult = await applyUniqueMatches(database, comparison, {
        dryRun: options.dryRun,
        mongoClient: options.mongoClient
    });

    if (!applyResult.dryRun && fetched.messages.length) {
        await database.collection('emailSaleJobs').insertOne({
            at: new Date().toISOString(),
            summary: comparison.summary,
            applied: applyResult.applied
        });
    }

    return {
        skipped: false,
        dryRun: isDryRun() || options.dryRun !== false,
        host: fetched.host,
        mailbox: fetched.mailbox,
        folders: fetched.folders,
        subjects: fetched.messages.map(message => message.subject),
        comparison,
        applyResult
    };
}

module.exports = {
    loadShopData,
    pollKeeraSales,
    applyUniqueMatches
};
