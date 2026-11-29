#!/usr/bin/env node
/**
 * Move jewelry / wearable embroidery PDFs from subject folders → Jewelry/
 */
const fs = require('fs');
const path = require('path');
const { parseArgs } = require('./lib/cli');
const { getRoot, CATEGORY_FOLDERS, firstSegment } = require('./lib/paths');
const { walkFiles } = require('./lib/walk');
const { loadManifest } = require('./lib/manifest');
const { isJewelryPattern } = require('./lib/jewelry-patterns');
const { moveFile } = require('./lib/fs-move');
const { ensureCatalog } = require('./lib/actions');

const TARGET = 'Jewelry';
const PATTERN_EXT = new Set(['.pdf']);

function manifestByRel(root) {
  const manifest = loadManifest(root);
  const byRel = new Map();
  for (const meta of Object.values(manifest.files || {})) {
    if (!meta || typeof meta !== 'object') continue;
    const rel = (meta.relPath || meta.finalPath || '').replace(/\\/g, '/');
    if (rel) byRel.set(rel, meta);
  }
  return byRel;
}

function isMovable(relPath, basename, byRel) {
  const top = firstSegment(relPath);
  if (top === TARGET || top === '_Duplicates' || top === '_catalog') return false;
  if (!CATEGORY_FOLDERS.includes(top)) return false;
  if (basename.startsWith('._') || relPath.includes('__MACOSX')) return false;
  const ext = path.extname(basename).toLowerCase();
  if (!PATTERN_EXT.has(ext)) return false;
  const meta = byRel.get(relPath.replace(/\\/g, '/'));
  return isJewelryPattern({
    basename,
    manifestMeta: meta,
    canonicalRelPath: meta && (meta.canonicalRelPath || meta.sourceRelPath),
  });
}

function main() {
  const { dryRun } = parseArgs();
  const root = getRoot();
  ensureCatalog(root);
  fs.mkdirSync(path.join(root, TARGET), { recursive: true });

  console.log(`${dryRun ? '[dry-run] ' : ''}Move jewelry patterns → ${TARGET}/`);
  console.log(`Root: ${root}`);

  const byRel = manifestByRel(root);
  const files = walkFiles(root, { includeSkipped: false });
  let count = 0;
  const byFrom = {};

  for (const file of files) {
    if (!isMovable(file.relPath, file.basename, byRel)) continue;
    const dest = path.join(root, TARGET, file.basename);
    moveFile(root, file.fullPath, dest, { dryRun, action: 'move-jewelry' });
    const from = firstSegment(file.relPath);
    byFrom[from] = (byFrom[from] || 0) + 1;
    count += 1;
  }

  console.log(`Files to move: ${count}`);
  for (const [folder, n] of Object.entries(byFrom).sort((a, b) => b[1] - a[1])) {
    console.log(`  ${folder}: ${n}`);
  }
  if (dryRun) console.log('No files moved. Re-run with --apply.');
}

main();
