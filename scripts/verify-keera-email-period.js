#!/usr/bin/env node
/**
 * Parse a Keera sales email by subject fragment and compare lines to MongoDB sales.
 * Requires lib/email-sales from git commit 7e4eb52 (restored temporarily).
 */
require('dotenv').config();
const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const { MongoClient } = require('mongodb');

const SUBJECT_NEEDLE = process.argv[2] || 'September 2nd-5th';
const LIB_COMMIT = '7e4eb52';
const libDir = path.join(__dirname, '..', 'lib', 'email-sales');

function ensureEmailLib() {
    if (!fs.existsSync(path.join(libDir, 'parser.js'))) {
        execSync(`git show ${LIB_COMMIT}:lib/email-sales > /dev/null 2>&1`);
        fs.mkdirSync(libDir, { recursive: true });
        const files = execSync(`git ls-tree -r --name-only ${LIB_COMMIT} lib/email-sales`, { encoding: 'utf8' })
            .trim()
            .split('\n')
            .filter(Boolean);
        for (const f of files) {
            const dest = path.join(__dirname, '..', f);
            fs.mkdirSync(path.dirname(dest), { recursive: true });
            const content = execSync(`git show ${LIB_COMMIT}:${f}`, { encoding: 'utf8', maxBuffer: 10 * 1024 * 1024 });
            fs.writeFileSync(dest, content);
        }
    }
}

async function main() {
    ensureEmailLib();
    const { fetchKeeraMessages } = require('../lib/email-sales/imap');
    const { parseKeeraEmail } = require('../lib/email-sales/parser');
    const { nameScore, pricesMatch } = require('../lib/email-sales/matcher');

    const fetched = await fetchKeeraMessages({ limit: 300, mailbox: 'INBOX' });
    const matches = fetched.messages.filter(m => new RegExp(SUBJECT_NEEDLE, 'i').test(m.subject || ''));
    if (!matches.length) {
        console.error('No inbox messages matching subject:', SUBJECT_NEEDLE);
        process.exit(2);
    }

    const client = new MongoClient(process.env.MONGODB_URI);
    await client.connect();
    const db = client.db(process.env.DB_NAME || 'embroidery_inventory');
    const inv = await db.collection('inventory').find({}).toArray();
    const sales = await db.collection('sales').find({}).toArray();

    for (const m of matches) {
        const parsed = await parseKeeraEmail(m);
        console.log('\n=== EMAIL ===');
        console.log('Subject:', m.subject);
        console.log('Received:', m.date);
        console.log('Parsed dateSold:', parsed.dateSold);
        console.log('Kind:', parsed.kind, 'Lines:', parsed.itemCount);
        console.log('--- Items in email ---');
        for (const line of parsed.items || []) {
            console.log(`  - ${line.description} | $${line.price}`);
        }

        console.log('--- Match to Sales tab ---');
        for (const line of parsed.items || []) {
            if (!line.price || line.price <= 0) {
                console.log(`  SKIP (zero price): ${line.description}`);
                continue;
            }
            const scored = inv
                .map(item => ({ item, score: nameScore(line.description, item) }))
                .filter(x => x.score >= 0.7 && pricesMatch(x.item.price, line.price))
                .sort((a, b) => b.score - a.score);
            const invMatch = scored[0]?.item;
            const saleMatch = sales.find(s =>
                pricesMatch(s.listedPrice, line.price) &&
                nameScore(line.description, { name: s.itemName, description: s.itemName }) >= 0.7
            );
            const status = saleMatch
                ? `REPORTED sale dateSold=${saleMatch.dateSold} item="${saleMatch.itemName}"`
                : invMatch && invMatch.status === 'sold'
                    ? `PARTIAL: inventory sold as "${invMatch.description || invMatch.name}" but NO sale row`
                    : invMatch
                        ? `MISSING: inventory "${invMatch.description || invMatch.name}" status=${invMatch.status}, no sale`
                        : 'MISSING: no inventory/sale match';
            console.log(`  ${line.description} ($${line.price}) → ${status}`);
        }
    }
    await client.close();
}

main().catch(err => {
    console.error(err);
    process.exit(1);
});
