'use strict';

const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');

const { GITHUB_ACTIONS, GITHUB_SHA, GITHUB_RUN_ID, GITHUB_RUN_ATTEMPT, GITHUB_EVENT_NAME } = process.env;
const output = process.argv[2];

assert.ok(output && process.argv.length === 3, 'A single evidence destination is required');
assert.equal(GITHUB_ACTIONS, 'true', 'Only a CI run can record verification evidence');
assert.match(GITHUB_SHA || '', /^[a-f0-9]{40}$/);
assert.match(GITHUB_RUN_ID || '', /^\d+$/);
assert.match(GITHUB_RUN_ATTEMPT || '', /^\d+$/);
assert.ok(['push', 'pull_request', 'workflow_dispatch'].includes(GITHUB_EVENT_NAME));
assert.equal(execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(), GITHUB_SHA,
    'The checked-out revision must match the CI revision');
assert.equal(execFileSync('git', ['status', '--porcelain', '--untracked-files=no'], { encoding: 'utf8' }), '',
    'Tracked files must match the tested revision');

const evidence = {
    format: 1,
    kind: 'ci-test-evidence',
    sourceCommit: GITHUB_SHA,
    version: require('../package.json').version,
    lockfileSha256: createHash('sha256').update(fs.readFileSync('package-lock.json')).digest('hex'),
    runId: GITHUB_RUN_ID,
    runAttempt: GITHUB_RUN_ATTEMPT,
    event: GITHUB_EVENT_NAME,
    runtime: process.version,
    recordedAt: new Date().toISOString()
};

fs.writeFileSync(output, JSON.stringify(evidence, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
