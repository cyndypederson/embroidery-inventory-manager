#!/usr/bin/env node
'use strict';

require('dotenv').config();
const path = require('path');
const fs = require('fs');

const root = path.join(__dirname, '..');
const required = [
    'm/index.html',
    'm/app.js',
    'm/app.css',
    'm/manifest.json',
    'sync-client.js',
    'lib/sync/patch.js',
    'lib/sync/meta.js'
];

for (const rel of required) {
    const p = path.join(root, rel);
    if (!fs.existsSync(p)) {
        console.error('Missing:', rel);
        process.exit(1);
    }
}

const html = fs.readFileSync(path.join(root, 'm/index.html'), 'utf8');
if (!html.includes('StitchSync') && !html.includes('sync-client.js')) {
    console.error('m/index.html missing sync-client');
    process.exit(1);
}
if (!html.includes('mProjectForm') || !html.includes('mAddProject')) {
    console.error('m/index.html missing project CRUD UI');
    process.exit(1);
}

const appJs = fs.readFileSync(path.join(root, 'm/app.js'), 'utf8');
if (!appJs.includes('openProjectEditor') || !appJs.includes('patchDelete')) {
    console.error('m/app.js missing project CRUD handlers');
    process.exit(1);
}

console.log('OK mobile /m scaffold');