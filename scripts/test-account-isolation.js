'use strict';

const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { randomBytes, randomUUID } = require('node:crypto');
const { once } = require('node:events');
const http = require('node:http');
const path = require('node:path');
const bcrypt = require('bcrypt');
const { MongoClient, ObjectId } = require('mongodb');
const { accountTestEnabled, requireLocalDevConfig, hostedTestConfig, verifyHostedTestDatabase } = require('../lib/account-test-config');

async function run() {
    const port = Number(process.env.SYNC_TEST_MONGO_PORT);
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
        throw new Error('Set SYNC_TEST_MONGO_PORT to a disposable local replica set port');
    }
    const uri = `mongodb://127.0.0.1:${port}/?directConnection=true`;
    const client = new MongoClient(uri, { serverSelectionTimeoutMS: 2000 });
    const base = 'embroidery_test_' + randomBytes(6).toString('hex');
    const accounts = [new ObjectId(), new ObjectId()];
    const databases = [base, ...accounts.map(id => base + '_' + id)];
    const identityDb = client.db(base);
    const password = randomUUID();
    const adminPassword = randomUUID();
    const env = {
        ...process.env, EMBROIDERY_ACCOUNT_TEST: '1', NODE_ENV: 'test',
        VERCEL: '', DB_NAME: base, MONGODB_URI: uri, SESSION_SECRET: randomUUID(),
        EMBROIDERY_BIND_HOST: '127.0.0.1', TENANT_ID: 'embroidery',
        APP_BUILD_REVISION: 'abc0123',
        ADMIN_USERNAME: 'fixture-admin', ADMIN_PASSWORD: adminPassword
    };
    assert.equal(accountTestEnabled(env), true);
    const hostedEnv = {
        EMBROIDERY_HOSTED_TEST: '1', VERCEL: '1', EMBROIDERY_TEST_PROJECT_ID: 'prj_Fixture',
        VERCEL_PROJECT_ID: 'prj_Fixture', EMBROIDERY_TEST_ORIGIN: 'https://embroidery-fixture-test.vercel.app',
        VERCEL_PROJECT_PRODUCTION_URL: 'embroidery-fixture-test.vercel.app', EMBROIDERY_TEST_DB_NAME: base,
        EMBROIDERY_TEST_MONGODB_URI: ['mongodb+srv://fixture', 'invalid@fixture.mongodb.net/'].join(':'),
        EMBROIDERY_TEST_DB_MARKER: randomBytes(32).toString('hex'),
        ADMIN_USERNAME: 'fixture-admin', ADMIN_PASSWORD: adminPassword, SESSION_SECRET: randomUUID()
    };
    assert.equal(hostedTestConfig(hostedEnv).database, base);
    for (const invalid of [{ VERCEL_PROJECT_ID: 'prj_Other' }, { MONGODB_URI: uri }, { DB_NAME: 'embroidery_inventory' },
        { EMBROIDERY_TEST_DB_NAME: 'embroidery_inventory' }, { EMBROIDERY_TEST_MONGODB_URI: uri },
        { VERCEL_PROJECT_PRODUCTION_URL: 'another.vercel.app' }, { EMBROIDERY_TEST_DB_MARKER: 'wrong' }]) {
        assert.throws(() => hostedTestConfig({ ...hostedEnv, ...invalid }), /dedicated Vercel project/);
    }
    const dev = { ...env, NODE_ENV: 'development', DB_NAME: 'embroidery_dev' };
    assert.doesNotThrow(() => requireLocalDevConfig(dev));
    for (const invalid of [{ NODE_ENV: 'production' }, { DB_NAME: base }, { DB_NAME: 'embroidery_inventory' },
        { MONGODB_URI: 'mongodb://example.test:27017/?directConnection=true' }, { SESSION_SECRET: '' }]) {
        assert.throws(() => requireLocalDevConfig({ ...dev, ...invalid }), /Local DEV requires/);
    }
    for (const invalid of [{ VERCEL: '1' }, { NODE_ENV: 'production' }, { DB_NAME: 'embroidery_inventory' },
        { MONGODB_URI: 'mongodb://example.test:27017/?directConnection=true' }, { EMBROIDERY_BIND_HOST: '0.0.0.0' },
        { SESSION_SECRET: '' }]) {
        assert.throws(() => accountTestEnabled({ ...env, ...invalid }), /disposable loopback/);
    }
    let server;
    let appPort;
    let shouldClean = false;
    async function start() {
        server = spawn(process.execPath, ['-e', `
            const server = require('./server').listen(0, '127.0.0.1', () => process.send(server.address().port));
        `], { cwd: path.resolve(__dirname, '..'), env, stdio: ['ignore', 'ignore', 'inherit', 'ipc'] });
        [appPort] = await Promise.race([
            once(server, 'message'),
            once(server, 'exit').then(() => { throw new Error('Account TEST exited before startup'); })
        ]);
    }
    async function stop() {
        if (server && server.exitCode === null && server.signalCode === null) {
            const stopped = once(server, 'exit');
            server.kill();
            await stopped;
        }
    }
    try {
        const topology = await client.db('admin').command({ hello: 1 });
        assert.ok(topology.setName && topology.isWritablePrimary);
        shouldClean = true;
        await assert.rejects(verifyHostedTestDatabase(identityDb, hostedEnv.EMBROIDERY_TEST_DB_MARKER), /marker mismatch/);
        await identityDb.collection('environment').insertOne({
            _id: 'embroidery-hosted-test', purpose: 'test', marker: hostedEnv.EMBROIDERY_TEST_DB_MARKER
        });
        await verifyHostedTestDatabase(identityDb, hostedEnv.EMBROIDERY_TEST_DB_MARKER);
        await assert.rejects(verifyHostedTestDatabase(identityDb, 'incorrect-marker'), /marker mismatch/);
        const passwordHash = await bcrypt.hash(password, 10);
        await identityDb.collection('users').insertMany(accounts.map((_id, index) => ({
            _id, username: 'fixture-' + index, passwordHash
        })));
        await start();

        async function api(route, { cookie, body, headers, method } = {}) {
            return fetch(`http://127.0.0.1:${appPort}${route}`, {
                method: method || (body === undefined ? 'GET' : 'POST'),
                headers: { ...(cookie ? { Cookie: cookie } : {}), 'Content-Type': 'application/json', ...headers },
                body: body === undefined ? undefined : JSON.stringify(body),
                signal: AbortSignal.timeout(5000)
            });
        }
        async function login(username, password) {
            const response = await api('/api/login', { body: { username, password } });
            assert.equal(response.status, 200);
            return response.headers.get('set-cookie').split(';')[0];
        }
        assert.match(await (await api('/')).text(), /TEST environment/);
        assert.equal((await api('/health')).status, 200);
        assert.equal((await api('/beta-test/app.js')).status, 200);
        for (const route of ['/m/', '/script.js', '/api/users/status']) {
            assert.equal((await api(route)).status, 404, route);
        }
        for (const route of ['/api/snapshot', '/api/sync-status', '/api/inventory',
            '/api/customers', '/api/sales', '/api/invoices']) {
            assert.equal((await api(route)).status, 401, route);
        }
        for (const route of ['/api/snapshot', '/api/inventory', '/api/customers', '/api/sales',
            '/api/invoices', '/api/shop-statement/parse', '/api/change-password']) {
            assert.equal((await api(route, { body: {} })).status, 401, route);
        }
        assert.equal((await api('/api/sync/patch', { body: {} })).status, 401);
        const admin = await login('fixture-admin', adminPassword);
        assert.equal((await api('/api/snapshot', { cookie: admin })).status, 403);
        const [first, second] = await Promise.all([login('fixture-0', password), login('fixture-1', password)]);
        assert.notEqual(first, second);
        const firstSnapshot = {
            baseRevision: 0,
            inventory: [{ _id: 'shared-id', description: 'first project', photos: ['data:image/png;base64,AA=='] }],
            customers: [{ _id: 'customer', name: 'first customer' }],
            sales: [{ id: 'sale', amount: 19 }],
            invoices: [{ _id: 'invoice', total: 19 }]
        };
        const saved = await api('/api/snapshot', { cookie: first, body: firstSnapshot });
        assert.equal(saved.status, 200);
        assert.equal((await saved.json()).meta.revision, 1);
        assert.equal((await api('/api/snapshot', { cookie: first, body: firstSnapshot })).status, 409);
        for (const collection of ['inventory', 'customers', 'sales', 'invoices']) {
            assert.equal((await api('/api/' + collection, { cookie: first, body: [] })).status, 400);
        }
        const malformed = await fetch(`http://127.0.0.1:${appPort}/api/snapshot`, {
            method: 'POST',
            headers: { Cookie: first, 'Content-Type': 'application/json' },
            body: '{"baseRevision":1,',
            signal: AbortSignal.timeout(5000)
        });
        assert.equal(malformed.status, 400);
        assert.deepEqual(await malformed.json(), { error: 'Invalid or incomplete request' });
        await new Promise((resolve, reject) => {
            const request = http.request({
                hostname: '127.0.0.1', port: appPort, path: '/api/snapshot', method: 'POST',
                headers: { Cookie: first, 'Content-Type': 'application/json', 'Content-Length': 512 }
            });
            request.on('error', error => { if (error.code !== 'ECONNRESET') reject(error); });
            request.on('close', resolve);
            request.write('{"baseRevision":1,', () => request.destroy());
        });
        const empty = await (await api('/api/snapshot', { cookie: second })).json();
        for (const collection of ['inventory', 'customers', 'sales', 'invoices']) {
            assert.deepEqual(empty[collection], []);
            assert.deepEqual(await (await api('/api/' + collection, { cookie: second })).json(), []);
        }
        assert.equal(empty.meta.revision, 0);
        const scopeHint = accounts[0].toHexString();
        const secondWrite = await api('/api/sync/patch', { cookie: second, headers: { 'X-Account-Id': scopeHint },
            body: { accountId: scopeHint, baseRevision: 0, changes: [
                { collection: 'inventory', op: 'upsert', doc: { _id: 'shared-id', description: 'second project' } }
            ] } });
        assert.equal(secondWrite.status, 200);
        assert.equal((await api('/api/inventory', {
            cookie: second, headers: { 'X-Base-Revision': '1' }, body: []
        })).status, 200);
        const conflict = await api('/api/sync/patch', { cookie: second, body: { baseRevision: 1, changes: [
            { collection: 'inventory', op: 'delete', key: { _id: 'shared-id' } }
        ] } });
        assert.equal(conflict.status, 409);
        const retained = await (await api('/api/snapshot?accountId=' + accounts[1], { cookie: first })).json();
        assert.equal(retained.inventory[0].description, 'first project');
        assert.deepEqual(retained.inventory[0].photos, firstSnapshot.inventory[0].photos);
        assert.equal(retained.customers[0].name, 'first customer');
        assert.equal(retained.sales[0].amount, 19);
        assert.equal(retained.invoices[0].total, 19);
        assert.equal(retained.meta.revision, 1);
        assert.equal((await (await api('/api/sync-status', { cookie: second })).json()).revision, 2);
        assert.equal(await client.db(databases[1]).collection('inventory').countDocuments(), 1);
        assert.equal(await client.db(databases[2]).collection('inventory').countDocuments(), 0);
        assert.equal(await identityDb.collection('inventory').countDocuments(), 0);
        const invite = { username: 'synthetic-invite' };
        assert.equal((await api('/api/beta/invites', { body: invite })).status, 401);
        assert.equal((await api('/api/beta/invites', { cookie: first, body: invite })).status, 403);
        const issued = await api('/api/beta/invites', { cookie: admin, body: invite });
        assert.equal(issued.status, 201);
        const { token } = await issued.json();
        const savedInvite = await identityDb.collection('betaInvites').findOne({ _id: invite.username });
        assert.equal(savedInvite.token, undefined);
        const register = { ...invite, password, token };
        assert.equal((await api('/api/beta/register', { body: { ...register, token: 'wrong' } })).status, 400);
        assert.equal((await api('/api/beta/invites', { cookie: admin, body: invite })).status, 409);
        const redemptions = await Promise.all([api('/api/beta/register', { body: register }),
            api('/api/beta/register', { body: register })]);
        assert.deepEqual(redemptions.map(response => response.status).sort(), [201, 400]);
        assert.equal((await api('/api/beta/register', { body: register })).status, 400);
        const invited = await login(invite.username, password);
        const feedback = { kind: 'problem', area: 'projects', message: 'Synthetic feedback', account: invite.username };
        assert.equal((await api('/api/beta/feedback', { body: feedback })).status, 401);
        assert.equal((await api('/api/beta/feedback', { cookie: second, body: feedback })).status, 409);
        assert.equal((await api('/api/beta/feedback', { cookie: invited, body: { ...feedback, message: ' ' } })).status, 400);
        assert.equal((await api('/api/beta/feedback', { cookie: invited,
            body: { ...feedback, environment: 'live', version: 'forged' } })).status, 201);
        assert.equal((await api('/api/beta/feedback', { cookie: invited })).status, 403);
        await stop();
        await start();
        const afterRestart = await api('/api/snapshot', { cookie: first });
        assert.equal(afterRestart.status, 200);
        assert.equal((await afterRestart.json()).inventory[0].description, 'first project');
        const [report] = await (await api('/api/beta/feedback', { cookie: admin })).json();
        assert.equal(report.environment, 'test');
        assert.equal(report.version, require('../package.json').version);
        assert.equal(report.build, 'abc0123');
        assert.equal(report.message, feedback.message);
        assert.equal(report.area, feedback.area);
        assert.equal(report.username, undefined);
        if (process.argv.includes('--browser')) {
            const { launch } = require('../test-utils/puppeteer-config');
            const browser = await launch();
            try {
                const page = await browser.newPage();
                for (const width of [375, 768]) {
                    await page.setViewport({ width, height: 820 });
                    await page.goto(`http://127.0.0.1:${appPort}/`, { waitUntil: 'domcontentloaded' });
                    await page.waitForSelector('#login', { visible: true });
                    assert.match(await page.$eval('header', header => header.textContent), /TEST environment/);
                    await page.type('#login [name=username]', width === 375 ? invite.username : 'fixture-1');
                    await page.type('#login [name=password]', password);
                    await page.click('#login button');
                    await page.waitForSelector('#feedback', { visible: true });
                    assert.equal(await page.$eval('#feedback textarea', el => el.value), '');
                    assert.deepEqual(await page.evaluate(() => [localStorage.length, sessionStorage.length]), [0, 0]);
                    const feedbackCount = await identityDb.collection('betaFeedback').countDocuments();
                    await page.type('#feedback textarea', 'Synthetic browser report');
                    await page.click('#feedback button');
                    await page.waitForFunction(() => document.querySelector('#status').textContent === 'Feedback sent.');
                    assert.equal(await identityDb.collection('betaFeedback').countDocuments(), feedbackCount + 1);
                    await page.type('#feedback textarea', 'Unsent synthetic draft');
                    await page.click('#logout');
                    await page.waitForSelector('#login', { visible: true });
                    assert.equal(await page.$eval('#feedback textarea', el => el.value), '');
                    console.log('OK TEST environment label, sign-in, feedback and logout at ' + width + 'px');
                }
            } finally {
                await browser.close();
            }
        }
        assert.equal((await api('/api/logout', { cookie: first, body: {} })).status, 200);
        assert.equal((await api('/api/snapshot', { cookie: first })).status, 401);
        const secondSessionId = decodeURIComponent(second.slice(second.indexOf('=') + 1)).slice(2).split('.')[0];
        const expired = await identityDb.collection('sessions').updateOne(
            { _id: secondSessionId }, { $set: { expires: new Date(0) } }
        );
        assert.equal(expired.matchedCount, 1);
        assert.equal((await api('/api/snapshot', { cookie: second })).status, 401);
        console.log('OK TEST isolation, snapshot, sync, invitations, private feedback and persistence across process restart');
    } finally {
        await stop();
        try {
            if (shouldClean) {
                for (const database of databases) await client.db(database).dropDatabase();
            }
        } finally {
            await client.close();
        }
    }
}

run().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
