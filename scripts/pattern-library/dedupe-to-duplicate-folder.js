#!/usr/bin/env node
/**
 * Move every member of a SHA-256 duplicate set into duplicate/ (flat; name collisions get _1, _2, …).
 */
const path = require('path');
const { parseArgs } = require('./lib/cli');
const { getRoot } = require('./lib/paths');
const { walkAllPdfs } = require('./lib/embroidery-walk');
const { sha256File } = require('./lib/hash');
const { loadManifest, saveManifest, upsertFile } = require('./lib/manifest');
const { moveFile } = require('./lib/fs-move');
const { ensureCatalog } = require('./lib/actions');

async function main() {
  const { dryRun } = parseArgs();
  const root = getRoot();
  console.log(`${dryRun ? '[dry-run] ' : ''}Dedupe → duplicate/: ${root}`);
  ensureCatalog(root);

  const skipTop = new Set(['_catalog', 'duplicate']);
  const files = walkAllPdfs(root, { skipTop });
  const byHash = new Map();

  let hashed = 0;
  for (const file of files) {
    const sha256 = await sha256File(file.fullPath);
    hashed += 1;
    if (hashed % 100 === 0) console.log(`  hashed ${hashed}/${files.length}...`);
    if (!byHash.has(sha256)) byHash.set(sha256, []);
    byHash.get(sha256).push({ ...file, sha256 });
  }

  const manifest = loadManifest(root);
  let sets = 0;
  let moveCount = 0;

  for (const [sha256, group] of byHash) {
    if (group.length < 2) continue;
    sets += 1;
    const dupDir = path.join(root, 'duplicate');
    for (const file of group) {
      const dest = path.join(dupDir, file.basename);
      if (path.resolve(file.fullPath) === path.resolve(dest)) continue;
      moveFile(root, file.fullPath, dest, { dryRun, sha256, action: 'dedupe-quarantine' });
      moveCount += 1;
      upsertFile(manifest, sha256, {
        relPath: path.relative(root, dest).replace(/\\/g, '/'),
        status: 'duplicate-quarantine',
        canonicalRelPath: null,
      });
    }
  }

  if (!dryRun) saveManifest(root, manifest);
  console.log(`Duplicate sets: ${sets}; files to move: ${moveCount}`);
  if (dryRun) console.log('No files moved. Re-run with --apply to execute.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
