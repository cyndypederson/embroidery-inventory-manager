'use strict';

const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { createHash, randomBytes, randomUUID } = require('node:crypto');
const { once } = require('node:events');
const path = require('node:path');
const bcrypt = require('bcrypt');
const { MongoClient } = require('mongodb');

async function run() {
    const port = Number(process.env.SYNC_TEST_MONGO_PORT);
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
        throw new Error('Set SYNC_TEST_MONGO_PORT to a disposable local replica set port');
    }
    const uri = `mongodb://127.0.0.1:${port}/?directConnection=true`;
    const client = new MongoClient(uri, { serverSelectionTimeoutMS: 2000 });
    const database = client.db(`embroidery_auth_test_${randomUUID().replaceAll('-', '')}`);
    let server;
    let shouldClean = false;
    try {
        const topology = await client.db('admin').command({ hello: 1 });
        assert.ok(topology.setName && topology.isWritablePrimary);
        shouldClean = true;
        await database.collection('users').insertOne({
            username: 'fixture-admin',
            role: 'partner',
            passwordHash: await bcrypt.hash('fixture-partner-password', 10)
        });
        server = spawn(process.execPath, ['-e', `
            const app = require('./server');
            const server = app.listen(0, '127.0.0.1', () => process.send(server.address().port));
        `], {
            cwd: path.resolve(__dirname, '..'),
            env: {
                ...process.env,
                MONGODB_URI: uri,
                DB_NAME: database.databaseName,
                NODE_ENV: 'production',
                VERCEL: '1',
                TENANT_ID: 'knitting',
                PARTNER_USERNAME: 'fixture-invite',
                DEFAULT_SHOP_CUSTOMER: '',
                ADMIN_USERNAME: 'fixture-admin',
                ADMIN_PASSWORD: 'fixture-admin-password',
                SESSION_SECRET: randomUUID()
            },
            stdio: ['ignore', 'ignore', 'ignore', 'ipc']
        });
        const appPort = await Promise.race([
            once(server, 'message').then(([value]) => value),
            once(server, 'exit').then(() => { throw new Error('Fixture server exited before startup'); })
        ]);
        async function post(route, body, cookie) {
            return fetch(`http://127.0.0.1:${appPort}${route}`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'X-Forwarded-Proto': 'https',
                    ...(cookie ? { Cookie: cookie } : {})
                },
                body: JSON.stringify(body),
                signal: AbortSignal.timeout(5000)
            });
        }
        const adminRoute = '/api/users/create';
        const partner = { username: 'fixture-new-partner', password: 'fixture-new-partner-password' };
        assert.equal((await post(adminRoute, partner)).status, 401);
        assert.equal((await post('/api/login', { username: 1, password: true })).status, 400);
        assert.equal((await post('/api/login', { username: 'fixture-admin', password: 'incorrect' })).status, 401);

        const partnerLogin = await post('/api/login', { username: 'fixture-admin', password: 'fixture-partner-password' });
        assert.equal(partnerLogin.status, 200);
        assert.equal((await partnerLogin.json()).isDbUser, true);
        const partnerCookie = partnerLogin.headers.get('set-cookie').split(';')[0];
        assert.equal((await post(adminRoute, partner, partnerCookie)).status, 403);
        assert.equal(await database.collection('users').countDocuments(), 1);

        const adminLogin = await post('/api/login', { username: 'fixture-admin', password: 'fixture-admin-password' }, partnerCookie);
        assert.equal(adminLogin.status, 200);
        assert.equal((await adminLogin.json()).isDbUser, false);
        const cookieHeader = adminLogin.headers.get('set-cookie');
        assert.match(cookieHeader, /; Secure(?:;|$)/);
        assert.match(cookieHeader, /; HttpOnly(?:;|$)/);
        assert.match(cookieHeader, /; SameSite=Lax(?:;|$)/);
        const adminCookie = cookieHeader.split(';')[0];
        assert.notEqual(adminCookie, partnerCookie);
        assert.equal((await post(adminRoute, partner, partnerCookie)).status, 401);
        assert.equal((await post(adminRoute, partner, adminCookie)).status, 200);
        const setup = await post('/api/users/setup-token', {}, adminCookie);
        assert.equal(setup.status, 200);
        const { token, expiresAt } = await setup.json();
        const pendingUser = { username: 'fixture-invite' };
        const tokenRecord = await database.collection('users').findOne(pendingUser);
        assert.equal(tokenRecord.setupToken, undefined);
        assert.equal(tokenRecord.setupTokenHash, createHash('sha256').update(token).digest('hex'));
        const redeem = '/api/users/set-password';
        const password = 'fixture-invite-password';
        assert.equal((await post(redeem, { token: '', password })).status, 400);
        await database.collection('users').updateOne(pendingUser,
            { $set: { setupTokenExpires: new Date(0).toISOString() } });
        assert.equal((await post(redeem, { token, password })).status, 400);
        await database.collection('users').updateOne(pendingUser,
            { $set: { setupTokenExpires: expiresAt } });
        const redemptions = await Promise.all([post(redeem, { token, password }), post(redeem, { token, password })]);
        assert.deepEqual(redemptions.map(response => response.status).sort(), [200, 400]);
        assert.equal((await post(redeem, { token, password })).status, 400);
        assert.equal((await post('/api/login', { username: 'fixture-invite', password })).status, 200);
        const legacyToken = randomBytes(32).toString('hex');
        await database.collection('users').updateOne(pendingUser, {
            $set: { passwordHash: null, setupToken: legacyToken, setupTokenExpires: expiresAt }
        });
        assert.equal((await post(redeem, { token: legacyToken, password })).status, 200);
        const activatedUser = await database.collection('users').findOne(pendingUser);
        assert.equal(activatedUser.setupToken, undefined);
        assert.equal(activatedUser.setupTokenHash, undefined);
        assert.equal((await post('/api/logout', {}, adminCookie)).status, 200);
        assert.equal((await post(adminRoute, partner, adminCookie)).status, 401);
        assert.equal(await database.collection('users').countDocuments(), 3);
        console.log('OK session rotation, admin authorization, cookies, logout, input and single-use setup links');
    } finally {
        if (server && server.exitCode === null && server.signalCode === null) {
            const stopped = once(server, 'exit');
            server.kill();
            await stopped;
        }
        try {
            if (shouldClean) await database.dropDatabase();
        } finally {
            await client.close();
        }
    }
}

run().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
