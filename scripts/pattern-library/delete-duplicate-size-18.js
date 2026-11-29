#!/usr/bin/env node
/**
 * In duplicate/, delete name_18.pdf when name_a4.pdf is also present (same design, paper size).
 */
const fs = require('fs');
const path = require('path');
const { parseArgs } = require('./lib/cli');
const { getRoot, getCatalogDir } = require('./lib/paths');
const { ensureCatalog, escapeCsv } = require('./lib/actions');
const { loadManifest, saveManifest } = require('./lib/manifest');

function main() {
  const { dryRun } = parseArgs();
  const root = getRoot();
  const dupDir = path.join(root, 'duplicate');
  ensureCatalog(root);

  if (!fs.existsSync(dupDir)) {
    console.log('No duplicate/ folder.');
    return;
  }

  const names = fs
    .readdirSync(dupDir)
    .filter((f) => f.toLowerCase().endsWith('.pdf') && !f.startsWith('.'));
  const set = new Set(names);
  const toDelete = [];

  for (const f of names) {
    if (!/_18\.pdf$/i.test(f)) continue;
    const a4 = f.replace(/_18\.pdf$/i, '_a4.pdf');
    if (set.has(a4)) {
      toDelete.push({
        basename: f,
        relPath: `duplicate/${f}`,
        fullPath: path.join(dupDir, f),
        pairedWith: a4,
      });
    }
  }

  toDelete.sort((a, b) => a.basename.localeCompare(b.basename));
  const logPath = path.join(getCatalogDir(root), 'deleted-size-18-duplicates.csv');
  const lines = ['timestamp,deleted,pair_kept_a4\n'];
  const manifest = loadManifest(root);
  let deleted = 0;

  for (const file of toDelete) {
    lines.push(
      [new Date().toISOString(), file.relPath, `duplicate/${file.pairedWith}`]
        .map(escapeCsv)
        .join(',') + '\n'
    );
    if (!dryRun) {
      fs.unlinkSync(file.fullPath);
      if (manifest.relByPath) delete manifest.relByPath[file.relPath];
      deleted += 1;
    }
  }

  fs.writeFileSync(logPath, lines.join(''));
  if (!dryRun) saveManifest(root, manifest);

  console.log(
    `${dryRun ? '[dry-run] ' : ''}Matched ${toDelete.length} _18.pdf file(s) with matching _a4.pdf in duplicate/`
  );
  console.log(`Log: ${logPath}`);
  if (dryRun) console.log('No files deleted. Re-run with --apply to delete.');
  else console.log(`Deleted: ${deleted}`);
}

main();
