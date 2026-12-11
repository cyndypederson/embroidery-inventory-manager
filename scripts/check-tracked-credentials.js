'use strict';

const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const files = execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8' }).split('\0').filter(Boolean);
const credentialUri = /mongodb(?:\+srv)?:\/\/[^/@\s"'<>:]+:[^/@\s"'<>]+@[^/\s"'<>]+/i;
const textFiles = /\.(?:[cm]?js|json|md|sh|ya?ml|txt|html|env|example|csv)$/i;
const findings = [];

for (const name of files) {
    const basename = path.basename(name);
    if ((/^\.env(?:\.|$)/i.test(basename) && !basename.endsWith('.example')) || basename === 'cookies.txt') {
        findings.push(name);
    } else if (textFiles.test(name) && fs.existsSync(name) && credentialUri.test(fs.readFileSync(name, 'utf8'))) {
        findings.push(name);
    }
}
if (findings.length) {
    console.error('Credential-shaped text or private configuration found in tracked files:');
    for (const name of findings) console.error(' - ' + name);
    process.exitCode = 1;
} else {
    console.log('OK tracked MongoDB URI and private configuration check');
}
