'use strict';

const { createHash } = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');
const { BSON, MongoClient } = require('mongodb');

const checksum = data => createHash('sha256').update(data).digest('hex');

async function verify(directory) {
    const manifest = JSON.parse(await fs.readFile(path.join(directory, 'manifest.json'), 'utf8'));
    if (![undefined, 2].includes(manifest.format)
        || !Array.isArray(manifest.collections) || !manifest.collections.length
        || new Set(manifest.collections.map(entry => entry.name)).size !== manifest.collections.length) {
        throw new Error('Invalid recovery manifest');
    }
    for (const { name, documents, sha256, metadataSha256 } of manifest.collections) {
        if (typeof name !== 'string' || !/^[\w-]+$/.test(name)) throw new Error('Invalid collection name');
        const metadataText = await fs.readFile(path.join(directory, name + '.metadata.json'), 'utf8');
        if (manifest.format === 2 && checksum(metadataText) !== metadataSha256) {
            throw new Error('Metadata checksum mismatch for ' + name);
        }
        const metadata = BSON.EJSON.parse(metadataText);
        if (!metadata.options || !Array.isArray(metadata.indexes)) throw new Error('Invalid collection metadata');
        const data = await fs.readFile(path.join(directory, name + '.bson'));
        if (checksum(data) !== sha256) {
            throw new Error('Checksum mismatch for ' + name);
        }
        let count = 0;
        for (let offset = 0; offset < data.length; count++) {
            const length = data.readInt32LE(offset);
            if (length < 5 || offset + length > data.length) throw new Error('Invalid BSON size');
            BSON.deserialize(data.subarray(offset, offset + length), { promoteValues: false });
            offset += length;
        }
        if (count !== documents) throw new Error('Document count mismatch for ' + name);
    }
    console.log('Verified BSON, checksums and readable metadata for ' + manifest.collections.length + ' collections');
}

async function capture(databaseName) {
    require('dotenv').config({ quiet: true });
    if (databaseName !== (process.env.DB_NAME || 'embroidery_inventory') || !process.env.MONGODB_URI) {
        throw new Error('Explicit database name must match the configured target');
    }
    const client = new MongoClient(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 8000 });
    try {
        const database = client.db(databaseName);
        const catalog = await database.listCollections().toArray();
        const entries = catalog.filter(({ name }) => name !== 'sessions');
        if (!entries.length || entries.some(({ type, name }) => type !== 'collection' || !/^[\w-]+$/.test(name))) {
            throw new Error('Empty database or unsupported collection layout');
        }
        const backupRoot = path.join(__dirname, '..', 'backups');
        await fs.mkdir(backupRoot, { recursive: true, mode: 0o700 });
        const directory = await fs.mkdtemp(path.join(backupRoot, 'recovery-'));
        const manifest = { format: 2, database: databaseName, startedAt: new Date().toISOString(), collections: [] };
        await client.withSession({ snapshot: true }, async session => {
            for (const { name, options } of entries) {
                const indexes = await database.collection(name).indexes();
                const file = await fs.open(path.join(directory, name + '.bson'), 'wx', 0o600);
                const hash = createHash('sha256');
                let documents = 0;
                try {
                    const cursor = database.collection(name).find({}, { session, raw: true });
                    for await (const document of cursor) {
                        await file.writeFile(document);
                        hash.update(document);
                        documents++;
                    }
                    await file.sync();
                } finally {
                    await file.close();
                }
                const metadataText = BSON.EJSON.stringify({ options, indexes }, { relaxed: false });
                manifest.collections.push({
                    name, documents, sha256: hash.digest('hex'), metadataSha256: checksum(metadataText)
                });
                await fs.writeFile(path.join(directory, name + '.metadata.json'), metadataText, { mode: 0o600, flag: 'wx' });
            }
        });
        await fs.writeFile(path.join(directory, 'manifest.json'), JSON.stringify(manifest, null, 2),
            { mode: 0o600, flag: 'wx' });
        await verify(directory);
        console.log('Recovery files: ' + directory);
    } finally {
        await client.close();
    }
}

async function run() {
    const [command, argument, ...extra] = process.argv.slice(2);
    if (!argument || extra.length || !['capture', 'verify'].includes(command)) {
        throw new Error('Usage: capture-recovery-snapshot.js capture DATABASE | verify DIRECTORY');
    }
    await (command === 'capture' ? capture(argument) : verify(argument));
}

run().catch(error => {
    console.error('Recovery snapshot failed (' + error.name + (error.code ? ', ' + error.code : '') + ')');
    process.exitCode = 1;
});
