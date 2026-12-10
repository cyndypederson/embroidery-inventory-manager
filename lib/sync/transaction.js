'use strict';

const { getSyncMeta, syncMetaResponse } = require('./meta');

async function syncTransaction(mongoClient, operation) {
    if (!mongoClient) throw new Error('A MongoDB transaction is required');
    const session = mongoClient.startSession();
    try {
        const run = () => session.withTransaction(() => operation(session), {
            readConcern: { level: 'snapshot' },
            writeConcern: { w: 'majority' }
        });
        try {
            return await run();
        } catch (error) {
            // The first two writes can race to insert the singleton metadata document.
            if (!error.syncMetaInsertRace) throw error;
            return await run();
        }
    } finally {
        await session.endSession();
    }
}

function requireBaseRevision(revision) {
    if (!Number.isSafeInteger(revision) || revision < 0) {
        throw Object.assign(new Error('A nonnegative integer baseRevision is required'), { status: 400 });
    }
}

async function assertBaseRevision(database, revision, session) {
    const meta = syncMetaResponse(await getSyncMeta(database, session));
    if (meta.revision !== revision) {
        throw Object.assign(new Error('Revision conflict'), { status: 409, meta });
    }
}

module.exports = { syncTransaction, requireBaseRevision, assertBaseRevision };
