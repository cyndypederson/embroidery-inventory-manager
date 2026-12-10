'use strict';

const assert = require('node:assert/strict');
const { once } = require('node:events');
const express = require('express');
const assets = require('../lib/public-assets');

async function run() {
    // The fixture never loads server.js, dotenv, or a database connection.
    const app = express();
    app.use(express.json());
    app.use(assets);

    let authenticated = false;
    let revision = 0;
    let patchRequests = 0;
    let inventory = [{
        _id: 'seed', description: 'Seed project', type: 'project',
        status: 'pending', quantity: 1, price: 10
    }];
    app.get('/api/config', (_, res) => res.json({}));
    app.get('/version.json', (_, res) => res.json({ version: require('../package.json').version }));
    app.get('/health', (_, res) => res.json({ status: 'OK', database: 'Connected' }));
    app.get('/api/auth/status', (_, res) => res.json({ authenticated, username: 'fixture' }));
    app.post('/api/login', (req, res) => {
        if (req.body.username !== 'fixture' || req.body.password !== 'fixture') return res.sendStatus(401);
        authenticated = true;
        res.json({ success: true });
    });
    app.get('/api/snapshot', (_, res) => authenticated
        ? res.json({ meta: { revision }, inventory, customers: [], sales: [], invoices: [] })
        : res.sendStatus(401));
    app.get('/api/sync-status', (_, res) => res.json({ revision }));
    app.post('/api/sync/patch', (req, res) => {
        patchRequests += 1;
        if (req.body.baseRevision !== revision) return res.status(409).json({ meta: { revision } });
        for (const { op, doc } of req.body.changes) {
            inventory = inventory.filter(item => item._id !== doc._id);
            if (op === 'upsert') inventory.push(doc);
        }
        res.json({ meta: { revision: ++revision } });
    });

    const server = app.listen(0, '127.0.0.1');
    let browser;
    try {
        await once(server, 'listening');
        const origin = `http://127.0.0.1:${server.address().port}`;
        for (const route of ['/', '/m', '/m/', '/script.js', '/m/app.js', '/m/app.css',
            '/manifest.json', '/m/manifest.json', '/logos/my-logo.png', '/fonts/embroidery.woff2']) {
            assert.equal((await fetch(origin + route)).status, 200, route);
        }
        for (const route of ['/data/auth.json', '/data/customers.json', '/server.js',
            '/package.json', '/.env', '/backups/', '/scripts/poll-shop-sales-email.js']) {
            assert.equal((await fetch(origin + route)).status, 404, route);
        }
        console.log('OK local asset allowlist');
        if (process.argv.includes('--assets-only')) return;

        const { launch } = require('../test-utils/puppeteer-config');
        browser = await launch();
        const page = await browser.newPage();
        page.setDefaultTimeout(8000);
        await page.evaluateOnNewDocument(() => {
            window.fixtureAlerts = [];
            window.alert = message => window.fixtureAlerts.push(message);
            window.confirm = () => true;
        });
        await page.setViewport({ width: 375, height: 812 });
        await page.setRequestInterception(true);
        page.on('request', request => {
            if (new URL(request.url()).origin === origin) return request.continue();
            return request.abort();
        });
        const openPhoneProjects = async pathname => {
            await page.goto(origin + pathname, { waitUntil: 'domcontentloaded' });
            await page.waitForSelector('#mApp:not([hidden])');
            await page.$eval('.m-tab[data-tab="projects"]', button => button.click());
            await page.waitForSelector('#mAddProject:not([hidden])');
        };
        await page.goto(origin + '/m', { waitUntil: 'domcontentloaded' });
        await page.$eval('#mLoginUser', input => { input.value = ''; });
        await page.type('#mLoginUser', 'fixture');
        await page.type('#mLoginPass', 'fixture');
        await page.click('#mLoginBtn');
        await page.waitForSelector('#mApp:not([hidden])');

        await openPhoneProjects('/m');
        await page.$eval('#mAddProject', button => button.click());
        await page.waitForSelector('#mProjectSheet.open:not([hidden])');
        await page.$eval('#mProjDescription', input => { input.value = 'New fixture project'; });
        await page.$eval('#mProjectForm', form => form.requestSubmit());
        await page.waitForFunction(() => document.body.innerText.includes('New fixture project'));
        assert.equal(revision, 1);

        const editProject = async description => {
            const found = await page.$$eval('[data-edit-project]', (buttons, label) => {
                const button = buttons.find(candidate => candidate.closest('.m-card').querySelector('h3').textContent === label);
                button?.click();
                return Boolean(button);
            }, description);
            assert.ok(found, `Project is visible: ${description}`);
            await page.waitForSelector('#mProjectSheet:not([hidden])');
        };
        await openPhoneProjects('/m/');
        await editProject('New fixture project');
        assert.equal(await page.$eval('#mProjDescription', input => input.value), 'New fixture project');
        await page.$eval('#mProjDescription', input => { input.value = 'Edited fixture project'; });
        await page.$eval('#mProjectForm', form => form.requestSubmit());
        await page.waitForFunction(() => document.body.innerText.includes('Edited fixture project'));
        assert.equal(revision, 2);

        await editProject('Edited fixture project');
        assert.equal(await page.$eval('#mProjDescription', input => input.value), 'Edited fixture project');
        await page.$eval('#mProjectDelete', button => button.click());
        await page.waitForFunction(() => !document.body.innerText.includes('Edited fixture project'));
        await openPhoneProjects('/m/');
        assert.equal((await page.$$('[data-edit-project]')).length, 1);
        assert.equal(revision, 3);
        await editProject('Seed project');
        await page.$eval('#mProjDescription', input => { input.value = 'Unsubmitted phone draft'; });
        inventory[0].description = 'Other device edit';
        revision += 1;
        for (let attempt = 0; attempt < 2; attempt++) {
            await page.$eval('#mProjectForm', form => form.requestSubmit());
            await page.waitForFunction(count => window.fixtureAlerts.length === count, {}, attempt + 1);
            const message = await page.evaluate(() => window.fixtureAlerts.at(-1));
            assert.match(message, /revision conflict|reload current data/i);
        }
        assert.equal(patchRequests, 4, 'The second stale attempt must stay on the client');
        assert.equal(inventory[0].description, 'Other device edit');
        await page.$eval('#mSyncReload', button => button.click());
        await page.waitForSelector('#mSyncBanner[hidden]');
        assert.equal(await page.$eval('#mProjDescription', input => input.value), 'Unsubmitted phone draft');
        await page.$eval('#mProjectClose', button => button.click());
        console.log('OK phone project create, edit, delete, conflict and reload at 375px');

        if (!process.argv.includes('--phone-only')) {
            await page.setViewport({ width: 375, height: 812 });
            await page.goto(origin + '/', { waitUntil: 'domcontentloaded' });
            await page.waitForFunction(() => document.body.classList.contains('user-authenticated'));
            await page.waitForFunction(() => typeof inventory !== 'undefined' && inventory.some(item => item._id === 'seed'));
            await page.evaluate(() => switchTab('projects'));
            for (const width of [375, 768, 769, 768]) {
                await page.setViewport({ width, height: 812 });
                const selector = width <= 768 ? '#mobileInventoryCards .project-card-mobile' : '#projectsCards .project-card';
                await page.waitForSelector(selector, { visible: true });
                assert.equal(await page.evaluate(() => isMobileLayout()), width <= 768);
            }
            console.log('OK desktop project rendering at 375px, 768px and 769px');
        }
    } finally {
        try {
            if (browser) await browser.close();
        } finally {
            if (server.listening) await new Promise(resolve => server.close(resolve));
        }
    }
}

run().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
