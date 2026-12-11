'use strict';

const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { BSON } = require('mongodb');

const fixture = fs.mkdtempSync(path.join(os.tmpdir(), 'embroidery-recovery-test-'));
const checksum = data => createHash('sha256').update(data).digest('hex');

try {
    const originalData = BSON.serialize({ _id: 'synthetic', counter: BSON.Long.fromNumber(14) });
    const originalMetadata = JSON.stringify({ options: {}, indexes: [{ name: '_id_', key: { _id: 1 } }] });
    const dataPath = path.join(fixture, 'sample.bson');
    const metadataPath = path.join(fixture, 'sample.metadata.json');
    const manifestPath = path.join(fixture, 'manifest.json');
    const collection = {
        name: 'sample', documents: 1, sha256: checksum(originalData), metadataSha256: checksum(originalMetadata)
    };
    const verify = expected => {
        const result = spawnSync(process.execPath, [path.join(__dirname, 'capture-recovery-snapshot.js'),
            'verify', fixture], { encoding: 'utf8' });
        assert.equal(result.status, expected, result.stderr);
    };
    fs.writeFileSync(dataPath, originalData);
    fs.writeFileSync(metadataPath, originalMetadata);
    fs.writeFileSync(manifestPath, JSON.stringify({ collections: [collection] }));
    verify(0);
    fs.writeFileSync(manifestPath, JSON.stringify({ format: 2, collections: [collection] }));
    verify(0);
    fs.writeFileSync(metadataPath, JSON.stringify({ options: {}, indexes: [] }));
    verify(1);
    fs.writeFileSync(metadataPath, originalMetadata);
    fs.appendFileSync(dataPath, 'damaged');
    verify(1);
    fs.writeFileSync(dataPath, originalData);
    fs.writeFileSync(manifestPath, JSON.stringify({ format: 8, collections: [collection] }));
    verify(1);
    fs.writeFileSync(manifestPath, JSON.stringify({ format: 2, collections: [] }));
    verify(1);
    console.log('OK legacy and current backup verification, damaged BSON, altered metadata and invalid manifests');
} finally {
    fs.rmSync(fixture, { recursive: true, force: true });
}
