#!/usr/bin/env node
/**
 * June 2026 folder policy + Oct inventory subfolders (not full golden restore).
 * Dry-run by default; pass --apply to move files.
 */
const { spawnSync } = require('child_process');
const path = require('path');

const script = path.join(__dirname, 'narrow-category-layout.js');
const args = ['--hybrid-inventory-subpaths', ...process.argv.slice(2)];
if (!args.includes('--apply')) {
  console.log('Hybrid layout (June rules + inventory subpaths). Dry-run; add --apply to move.\n');
}

const r = spawnSync(process.execPath, [script, ...args], { stdio: 'inherit' });
process.exit(r.status ?? 1);
