'use strict';

const { ObjectId } = require('mongodb');
const { bumpSyncRevision } = require('./meta');
const { syncTransaction, requireBaseRevision, assertBaseRevision } = require('./transaction');

const ALLOWED_COLLECTIONS = new Set(['inventory', 'customers', 'sales', 'invoices']);

function docFilter(collection, doc) {
    if (!doc || typeof doc !== 'object') {
        throw new Error('Missing document for patch');
    }
    if (collection === 'sales') {
        const id = typeof doc.id === 'string' || Number.isFinite(doc.id) ? doc.id : null;
        if (!id) throw new Error('sales patch requires doc.id');
        return { id };
    }
    if (typeof doc._id !== 'string' && !Number.isFinite(doc._id) && !(doc._id instanceof ObjectId)) throw new Error(`${collection} patch requires doc._id`);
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
        if (op === 'upsert' && (!entry.doc || typeof entry.doc !== 'object' || Array.isArray(entry.doc))) {
            throw new Error(`upsert requires doc at changes[${index}]`);
        }
        const keyDoc = op === 'delete' ? (entry.doc || entry.key) : entry.doc;
        return { collection, op, doc: entry.doc, filter: docFilter(collection, keyDoc) };
    });
}

async function applyPatch(database, baseRevision, changes, { mongoClient } = {}) {
    const normalized = validateChanges(changes);
    requireBaseRevision(baseRevision);
    return syncTransaction(mongoClient, async (session) => {
        const opts = { session };
        await assertBaseRevision(database, baseRevision, session);

        for (const change of normalized) {
            const col = database.collection(change.collection);
            let filter = change.filter;
            // Old full snapshots could persist serialized ObjectIds as strings.
            if (filter._id instanceof ObjectId) {
                const stringId = filter._id.toHexString();
                const existing = await col.findOne(filter, opts) || await col.findOne({ _id: stringId }, opts);
                filter = { _id: existing?._id ?? stringId };
            }
            if (change.op === 'delete') {
                await col.deleteOne(filter, opts);
            } else {
                const doc = { ...change.doc };
                if (filter._id !== undefined) doc._id = filter._id;
                await col.replaceOne(filter, doc, { upsert: true, ...opts });
            }
        }

        return bumpSyncRevision(database, session);
    });
}

module.exports = {
    ALLOWED_COLLECTIONS,
    docFilter,
    validateChanges,
    applyPatch
};