#!/usr/bin/env node
'use strict';

const { spawnSync } = require('node:child_process');

for (const script of ['test:ci', 'test:smoke:isolated']) {
    const result = spawnSync('npm', ['run', script], { cwd: __dirname, stdio: 'inherit' });
    if (result.error) throw result.error;
    if (result.status !== 0) {
        process.exitCode = result.status || 1;
        break;
    }
}
