#!/usr/bin/env node
'use strict';

const assert = require('assert');
const { validateChanges, docFilter } = require('../lib/sync/patch');

assert.throws(() => validateChanges([]), /required/);

const upserts = validateChanges([
    { collection: 'inventory', op: 'upsert', doc: { _id: 'abc', description: 'Test' } },
    { collection: 'sales', op: 'delete', doc: { id: 'sale-1' } }
]);
assert.strictEqual(upserts.length, 2);
assert.deepStrictEqual(upserts[1].filter, { id: 'sale-1' });

assert.throws(() => {
    validateChanges([{ collection: 'nope', op: 'upsert', doc: { _id: 'x' } }]);
}, /Invalid collection/);

assert.deepStrictEqual(docFilter('inventory', { _id: '177' }), { _id: '177' });

console.log('OK sync patch unit tests');

require('dotenv').config();
if (process.env.MONGODB_URI) {
    const { MongoClient } = require('mongodb');
    const { getSyncMeta, bumpSyncRevision } = require('../lib/sync/meta');
    const { applyPatch } = require('../lib/sync/patch');

    (async () => {
        const client = new MongoClient(process.env.MONGODB_URI);
        await client.connect();
        const db = client.db(process.env.DB_NAME || 'embroidery_inventory');
        const meta = await getSyncMeta(db);
        const base = Number(meta.revision);
        const testId = `sync-test-${Date.now()}`;
        try {
            const after = await applyPatch(db, base, [{
                collection: 'inventory',
                op: 'upsert',
                doc: { _id: testId, description: 'Sync patch test', status: 'pending', type: 'project' }
            }], { mongoClient: client });
            assert.ok(after.revision > base);
            const conflict = await applyPatch(db, base, [{
                collection: 'inventory',
                op: 'delete',
                doc: { _id: testId }
            }], { mongoClient: client }).catch(e => e);
            assert.strictEqual(conflict.status, 409);
            await db.collection('inventory').deleteOne({ _id: testId });
            console.log('OK sync patch integration tests');
        } finally {
            await client.close();
        }
    })().catch(err => {
        console.error('Integration test failed:', err.message);
        process.exit(1);
    });
}