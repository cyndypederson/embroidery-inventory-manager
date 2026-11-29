'use strict';

const { ObjectId } = require('mongodb');
const { getSyncMeta, bumpSyncRevision, syncMetaResponse } = require('./meta');

const ALLOWED_COLLECTIONS = new Set(['inventory', 'customers', 'sales', 'invoices']);

function docFilter(collection, doc) {
    if (!doc || typeof doc !== 'object') {
        throw new Error('Missing document for patch');
    }
    if (collection === 'sales') {
        const id = doc.id != null ? String(doc.id) : null;
        if (!id) throw new Error('sales patch requires doc.id');
        return { id };
    }
    if (doc._id == null) throw new Error(`${collection} patch requires doc._id`);
    const id = doc._id;
    if (typeof id === 'string' && ObjectId.isValid(id) && String(new ObjectId(id)) === id) {
        return { _id: new ObjectId(id) };
    }
    return { _id: id };
}

function validateChanges(changes) {
    if (!Array.isArray(changes) || !changes.length) {
        throw new Error('changes array is required');
    }
    return changes.map((entry, index) => {
        const collection = String(entry?.collection || '');
        const op = String(entry?.op || '');
        if (!ALLOWED_COLLECTIONS.has(collection)) {
            throw new Error(`Invalid collection at changes[${index}]`);
        }
        if (op !== 'upsert' && op !== 'delete') {
            throw new Error(`Invalid op at changes[${index}]`);
        }
        if (op === 'upsert' && (!entry.doc || typeof entry.doc !== 'object')) {
            throw new Error(`upsert requires doc at changes[${index}]`);
        }
        const keyDoc = op === 'delete' ? (entry.doc || entry.key) : entry.doc;
        return { collection, op, doc: entry.doc, filter: docFilter(collection, keyDoc) };
    });
}

async function applyPatch(database, baseRevision, changes, { mongoClient } = {}) {
    const normalized = validateChanges(changes);
    const base = Number(baseRevision);
    if (!Number.isFinite(base)) {
        const err = new Error('baseRevision is required');
        err.status = 400;
        throw err;
    }

    const run = async (session) => {
        const opts = session ? { session } : {};
        const meta = await getSyncMeta(database);
        const current = Number(meta.revision || 0);
        if (current !== base) {
            const err = new Error('Revision conflict');
            err.status = 409;
            err.meta = syncMetaResponse(meta);
            throw err;
        }

        for (const change of normalized) {
            const col = database.collection(change.collection);
            if (change.op === 'delete') {
                await col.deleteOne(change.filter, opts);
            } else {
                await col.replaceOne(change.filter, change.doc, { upsert: true, ...opts });
            }
        }

        return bumpSyncRevision(database, session);
    };

    if (mongoClient) {
        const session = mongoClient.startSession();
        try {
            let result;
            await session.withTransaction(async () => {
                result = await run(session);
            });
            return result;
        } finally {
            await session.endSession();
        }
    }

    return run(null);
}

module.exports = {
    ALLOWED_COLLECTIONS,
    docFilter,
    validateChanges,
    applyPatch
};