'use strict';

const { getSyncMeta, bumpSyncRevision, syncMetaResponse } = require('./meta');
const { syncTransaction, requireBaseRevision, assertBaseRevision } = require('./transaction');

const collections = ['inventory', 'customers', 'sales', 'invoices'];

async function readSnapshot(database, mongoClient) {
    return syncTransaction(mongoClient, async session => {
        const snapshot = { meta: syncMetaResponse(await getSyncMeta(database, session)) };
        for (const name of collections) {
            snapshot[name] = await database.collection(name).find({}, { session }).toArray();
        }
        return snapshot;
    });
}

async function writeSnapshot(database, mongoClient, payload) {
    requireBaseRevision(payload.baseRevision);
    const rows = Object.fromEntries(collections.map(name => [name, payload[name]]));
    return replaceCollections(database, mongoClient, rows, payload.baseRevision);
}

async function replaceCollections(database, mongoClient, rowsByCollection, baseRevision) {
    for (const rows of Object.values(rowsByCollection)) {
        if (!Array.isArray(rows) || rows.some(row => !row || typeof row !== 'object' || Array.isArray(row))) {
            throw Object.assign(new Error('Each collection must be an array of documents'), { status: 400 });
        }
    }
    return syncTransaction(mongoClient, async session => {
        if (baseRevision !== undefined) await assertBaseRevision(database, baseRevision, session);
        for (const [name, rows] of Object.entries(rowsByCollection)) {
            const collection = database.collection(name);
            await collection.deleteMany({}, { session });
            if (rows.length) await collection.insertMany(rows.map(row => ({ ...row })), { session });
        }
        return bumpSyncRevision(database, session);
    });
}

module.exports = { readSnapshot, writeSnapshot, replaceCollections };
