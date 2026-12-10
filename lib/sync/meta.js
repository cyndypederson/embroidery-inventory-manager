'use strict';

const SYNC_META_ID = 'sync_meta';
const META_COLLECTION = 'meta';

function syncMetaResponse(doc) {
    const revision = doc?.revision != null ? Number(doc.revision) : 0;
    const updatedAt = doc?.updatedAt || new Date(0).toISOString();
    return { revision, updatedAt };
}

async function getSyncMeta(database, session) {
    return database.collection(META_COLLECTION).findOne(
        { _id: SYNC_META_ID }, { session }
    );
}

async function bumpSyncRevision(database, session) {
    try {
        const doc = await database.collection(META_COLLECTION).findOneAndUpdate(
            { _id: SYNC_META_ID },
            { $inc: { revision: 1 }, $set: { updatedAt: new Date().toISOString() } },
            { session, upsert: true, returnDocument: 'after' }
        );
        return syncMetaResponse(doc);
    } catch (error) {
        if (error.code === 11000) error.syncMetaInsertRace = true;
        throw error;
    }
}

module.exports = {
    SYNC_META_ID,
    META_COLLECTION,
    syncMetaResponse,
    getSyncMeta,
    bumpSyncRevision
};