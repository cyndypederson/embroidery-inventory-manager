'use strict';

const express = require('express');
const path = require('node:path');

const router = express.Router();
const root = path.join(__dirname, '..');

const files = {
    '/': 'index.html',
    '/index.html': 'index.html',
    '/styles.css': 'styles.css',
    '/script.js': 'script.js',
    '/sync-client.js': 'sync-client.js',
    '/manifest.json': 'manifest.json',
    '/logo.png': 'logo.png',
    '/logo.svg': 'logo.svg',
    '/m': 'm/index.html',
    '/m/index.html': 'm/index.html',
    '/m/app.js': 'm/app.js',
    '/m/app.css': 'm/app.css',
    '/m/manifest.json': 'm/manifest.json'
};

for (const [url, file] of Object.entries(files)) {
    router.get(url, (req, res) => res.sendFile(file, { root }));
}

router.use('/fonts', express.static(path.join(root, 'fonts'), { index: false }));
router.use('/logos', express.static(path.join(root, 'public', 'logos'), { index: false }));

module.exports = router;
