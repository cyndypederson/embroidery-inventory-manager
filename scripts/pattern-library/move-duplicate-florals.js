#!/usr/bin/env node
/**
 * Move floral / plant PDFs from duplicate/ → Florals and Plants/
 */
const fs = require('fs');
const path = require('path');
const { parseArgs } = require('./lib/cli');
const { getRoot, getCatalogDir } = require('./lib/paths');
const { moveFile } = require('./lib/fs-move');
const { ensureCatalog, escapeCsv } = require('./lib/actions');
const { sha256File } = require('./lib/hash');
const { loadManifest, saveManifest } = require('./lib/manifest');
const { isFloralOrPlant, TARGET } = require('./lib/floral-match');

async function main() {
  const { dryRun } = parseArgs();
  const root = getRoot();
  const dupDir = path.join(root, 'duplicate');
  const destDir = path.join(root, TARGET);
  ensureCatalog(root);
  fs.mkdirSync(destDir, { recursive: true });

  if (!fs.existsSync(dupDir)) {
    console.log('No duplicate/ folder.');
    return;
  }

  const manifest = loadManifest(root);
  const names = fs
    .readdirSync(dupDir)
    .filter((f) => f.toLowerCase().endsWith('.pdf') && !f.startsWith('.'));
  names.sort();

  const logPath = path.join(getCatalogDir(root), 'moved-duplicate-florals.csv');
  const lines = ['timestamp,from,to,reason\n'];
  let moved = 0;

  for (const basename of names) {
    const rel = `duplicate/${basename}`;
    const sha = manifest.relByPath?.[rel];
    const meta = (sha && manifest.files[sha]) || {};
    const canonicalRelPath = meta.canonicalRelPath || '';

    if (!isFloralOrPlant({ basename, canonicalRelPath })) continue;

    const reason =
      canonicalRelPath && /floral|flower|plant|botanical|houseplant/i.test(canonicalRelPath)
        ? 'canonical'
        : 'filename';

    const from = path.join(dupDir, basename);
    const sha256 = sha || (await sha256File(from));
    const finalPath = moveFile(root, from, path.join(destDir, basename), {
      dryRun,
      sha256,
      action: 'move-duplicate-florals',
    });
    const toRel = path.relative(root, finalPath).replace(/\\/g, '/');
    lines.push(
      [new Date().toISOString(), rel, toRel, reason].map(escapeCsv).join(',') + '\n'
    );
    if (manifest.relByPath) {
      delete manifest.relByPath[rel];
      manifest.relByPath[toRel] = sha256;
    }
    manifest.files[sha256] = {
      ...manifest.files[sha256],
      sha256,
      relPath: toRel,
      category: TARGET,
      status: 'sorted',
    };
    moved += 1;
  }

  fs.writeFileSync(logPath, lines.join(''));
  if (!dryRun) saveManifest(root, manifest);

  console.log(`${dryRun ? '[dry-run] ' : ''}Florals/plants in duplicate/: ${moved} → ${TARGET}/`);
  console.log(`Log: ${logPath}`);
  if (dryRun) console.log('No files moved. Re-run with --apply to execute.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
