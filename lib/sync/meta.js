'use strict';

const SYNC_META_ID = 'sync_meta';
const META_COLLECTION = 'meta';

function syncMetaResponse(doc) {
    const revision = doc?.revision != null ? Number(doc.revision) : 0;
    const updatedAt = doc?.updatedAt || new Date(0).toISOString();
    return { revision, updatedAt };
}

async function getSyncMeta(database) {
    const col = database.collection(META_COLLECTION);
    let doc = await col.findOne({ _id: SYNC_META_ID });
    if (!doc) {
        const seed = {
            _id: SYNC_META_ID,
            revision: 0,
            updatedAt: new Date().toISOString()
        };
        await col.insertOne(seed);
        doc = seed;
    }
    return doc;
}

async function bumpSyncRevision(database, session) {
    const col = database.collection(META_COLLECTION);
    const now = new Date().toISOString();
    const opts = session ? { session } : {};
    const existing = await col.findOne({ _id: SYNC_META_ID }, opts);
    if (!existing) {
        const doc = { _id: SYNC_META_ID, revision: 1, updatedAt: now };
        await col.insertOne(doc, opts);
        return syncMetaResponse(doc);
    }
    const next = Number(existing.revision || 0) + 1;
    await col.updateOne(
        { _id: SYNC_META_ID },
        { $set: { revision: next, updatedAt: now } },
        opts
    );
    return { revision: next, updatedAt: now };
}

module.exports = {
    SYNC_META_ID,
    META_COLLECTION,
    syncMetaResponse,
    getSyncMeta,
    bumpSyncRevision
};