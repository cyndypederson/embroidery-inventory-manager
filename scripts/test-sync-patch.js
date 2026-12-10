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

assert.throws(() => docFilter('inventory', { _id: {} }), /doc\._id/);

async function checkClientConflictRecovery() {
    const fs = require('node:fs');
    const path = require('node:path');
    const vm = require('node:vm');
    let reloads = 0;
    let posts = 0;
    const context = vm.createContext({
        document: { visibilityState: 'visible' },
        console: { warn() {} },
        fetch: async (_, options) => {
            if (options.method === 'POST') {
                posts += 1;
                return { status: 409, json: async () => ({ meta: { revision: 3 } }) };
            }
            return { ok: true, json: async () => ({ revision: 3 }) };
        }
    });
    vm.runInContext(fs.readFileSync(path.join(__dirname, '../sync-client.js'), 'utf8'), context);
    const sync = context.StitchSync;
    sync.setRevision({ revision: 2 });
    sync.configure({
        onReload: async () => {
            reloads += 1;
            if (reloads === 1) throw new Error('Fixture reload failure');
            sync.setRevision({ revision: 3 });
        }
    });
    await sync.pollOnce();
    assert.equal(sync.getRevision(), 2);
    await sync.pollOnce();
    assert.equal(reloads, 2);
    assert.equal(sync.getRevision(), 3);

    sync.setRevision({ revision: 2 });
    await assert.rejects(sync.savePatch([]), { status: 409 });
    assert.equal(sync.getRevision(), 2);
    await assert.rejects(sync.savePatch([]), { status: 409 });
    assert.equal(posts, 1);
}

checkClientConflictRecovery().then(() => console.log('OK browser sync conflict and reload tests')).catch(error => {
    console.error(error);
    process.exitCode = 1;
});
