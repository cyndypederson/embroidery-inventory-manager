#!/usr/bin/env node
/**
 * Move letter / monogram / alphabet patterns from subject folders → Letters/
 */
const fs = require('fs');
const path = require('path');
const { parseArgs } = require('./lib/cli');
const { getRoot, CATEGORY_FOLDERS, firstSegment } = require('./lib/paths');
const { walkFiles } = require('./lib/walk');
const { isLetterPatternBasename } = require('./lib/letter-patterns');
const { moveFile } = require('./lib/fs-move');
const { ensureCatalog } = require('./lib/actions');

const TARGET = 'Letters';
const PATTERN_EXT = new Set(['.pdf', '.png', '.jpg', '.jpeg', '.zip', '.svg']);

function isMovable(relPath, basename) {
  const top = firstSegment(relPath);
  if (top === TARGET || top === '_Duplicates' || top === '_catalog') return false;
  if (!CATEGORY_FOLDERS.includes(top)) return false;
  if (basename.startsWith('._') || relPath.includes('__MACOSX')) return false;
  const ext = path.extname(basename).toLowerCase();
  if (!PATTERN_EXT.has(ext)) return false;
  return isLetterPatternBasename(basename);
}

function main() {
  const { dryRun } = parseArgs();
  const root = getRoot();
  ensureCatalog(root);
  fs.mkdirSync(path.join(root, TARGET), { recursive: true });

  console.log(`${dryRun ? '[dry-run] ' : ''}Move letter patterns → ${TARGET}/`);
  console.log(`Root: ${root}`);

  const files = walkFiles(root, { includeSkipped: false });
  let count = 0;
  const byFrom = {};

  for (const file of files) {
    if (!isMovable(file.relPath, file.basename)) continue;
    const dest = path.join(root, TARGET, file.basename);
    moveFile(root, file.fullPath, dest, { dryRun, action: 'move-monograms' });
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
