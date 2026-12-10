'use strict';

const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { MongoClient } = require('mongodb');
const { applyPatch } = require('../lib/sync/patch');
const { readSnapshot, writeSnapshot } = require('../lib/sync/snapshot');
const { applyUniqueMatches } = require('../lib/email-sales/poll');

async function run() {
    const port = process.env.SYNC_TEST_MONGO_PORT;
    if (!port || !/^\d{1,5}$/.test(port) || Number(port) < 1 || Number(port) > 65535) {
        throw new Error('Set SYNC_TEST_MONGO_PORT to a local disposable MongoDB replica set port.');
    }

    const client = new MongoClient(`mongodb://127.0.0.1:${port}/?directConnection=true`, {
        serverSelectionTimeoutMS: 2000
    });
    const db = client.db(`embroidery_sync_test_${randomUUID().replaceAll('-', '')}`);
    let connected = false;
    try {
        await client.connect();
        const topology = await client.db('admin').command({ hello: 1 });
        if (!topology.setName || !topology.isWritablePrimary) {
            throw new Error('The isolated test server must be a writable replica set primary.');
        }
        connected = true;
        const change = { collection: 'inventory', op: 'upsert', doc: { _id: 'test-project', description: 'Fixture' } };
        const after = await applyPatch(db, 0, [change], { mongoClient: client });
        assert.equal(after.revision, 1);
        assert.equal(await db.collection('inventory').countDocuments(), 1);
        const concurrent = await Promise.allSettled([1, 2].map(n => applyPatch(db, 1, [{
            ...change, doc: { _id: `concurrent-${n}`, description: 'Fixture' }
        }], { mongoClient: client })));
        assert.equal(concurrent.filter(result => result.status === 'fulfilled').length, 1);
        assert.equal(concurrent.find(result => result.status === 'rejected').reason.status, 409);

        const existingSale = { _id: 'existing-sale', id: 'existing-sale' };
        await db.collection('sales').insertOne(existingSale);
        await assert.rejects(applyPatch(db, 2, [
            { ...change, doc: { _id: 'rolled-back', description: 'Fixture' } },
            { collection: 'sales', op: 'upsert', doc: { ...existingSale, id: 'duplicate-key' } }
        ], { mongoClient: client }), { code: 11000 });
        assert.equal(await db.collection('inventory').countDocuments({ _id: 'rolled-back' }), 0);
        assert.equal((await db.collection('meta').findOne({ _id: 'sync_meta' })).revision, 2);
        const snapshot = await readSnapshot(db, client);
        assert.equal(snapshot.meta.revision, 2);
        await assert.rejects(writeSnapshot(db, client, { baseRevision: 2, inventory: [] }), { status: 400 });
        await assert.rejects(writeSnapshot(db, client, {
            ...snapshot, baseRevision: 1
        }), { status: 409 });
        const written = await writeSnapshot(db, client, {
            ...snapshot, baseRevision: 2, customers: [{ _id: 'synthetic-customer', name: 'Fixture' }]
        });
        assert.equal(written.revision, 3);
        const validated = await readSnapshot(db, client);
        assert.equal(validated.inventory.length, 2);
        assert.equal(validated.customers.length, 1);

        process.env.EMAIL_SALES_DRY_RUN = 'false';
        const comparison = { rows: [{
            outcome: 'unique_match', candidates: [{ _id: 'test-project' }],
            emailDateSold: '2026-01-01', registerAmount: 12
        }] };
        const options = { dryRun: false, mongoClient: client };
        assert.equal((await applyUniqueMatches(db, comparison, { ...options, dryRun: true })).applied, 0);
        await db.command({
            collMod: 'sales',
            validator: { fixtureAllowInsert: true }
        });
        await assert.rejects(applyUniqueMatches(db, comparison, options), { code: 121 });
        assert.equal((await db.collection('inventory').findOne({ _id: 'test-project' })).status, undefined);
        assert.equal((await readSnapshot(db, client)).meta.revision, 3);
        await db.command({ collMod: 'sales', validator: {} });
        const imports = await Promise.all([1, 2].map(() => applyUniqueMatches(db, comparison, options)));
        assert.equal(imports.reduce((total, result) => total + result.applied, 0), 1);
        assert.equal(await db.collection('sales').countDocuments({ itemId: 'test-project' }), 1);
        assert.equal((await readSnapshot(db, client)).meta.revision, 4);
        await assert.rejects(applyPatch(db, 0, [change], { mongoClient: client }), { status: 409 });
    } finally {
        try {
            if (connected) await db.dropDatabase();
        } finally {
            await client.close();
        }
    }
}

run().then(() => console.log('OK isolated sync integration')).catch(error => {
    console.error(error.message);
    process.exitCode = 1;
});
