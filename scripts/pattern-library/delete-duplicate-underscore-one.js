#!/usr/bin/env node
/**
 * In duplicate/, delete foo_1.pdf when foo.pdf is also present (re-download suffix).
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
    if (!/_1\.pdf$/i.test(f)) continue;
    const base = f.replace(/_1\.pdf$/i, '.pdf');
    if (set.has(base)) {
      toDelete.push({
        basename: f,
        relPath: `duplicate/${f}`,
        fullPath: path.join(dupDir, f),
        pairedWith: base,
      });
    }
  }

  toDelete.sort((a, b) => a.basename.localeCompare(b.basename));
  const logPath = path.join(getCatalogDir(root), 'deleted-underscore-one-duplicates.csv');
  const header = 'timestamp,deleted,pair_kept\n';
  const lines = [header];
  const manifest = loadManifest(root);
  let deleted = 0;

  for (const file of toDelete) {
    lines.push(
      [new Date().toISOString(), file.relPath, `duplicate/${file.pairedWith}`]
        .map(escapeCsv)
        .join(',')
    );
    if (!dryRun) {
      fs.unlinkSync(file.fullPath);
      if (manifest.relByPath) delete manifest.relByPath[file.relPath];
      deleted += 1;
    }
  }

  fs.writeFileSync(logPath, `${lines.join('\n')}\n`);
  if (!dryRun) saveManifest(root, manifest);

  console.log(
    `${dryRun ? '[dry-run] ' : ''}Matched ${toDelete.length} _1.pdf file(s) with base name also in duplicate/`
  );
  console.log(`Log: ${logPath}`);
  if (dryRun) console.log('No files deleted. Re-run with --apply to delete.');
  else console.log(`Deleted: ${deleted}`);
}

main();
