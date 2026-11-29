#!/usr/bin/env node
/**
 * Delete PDFs named *_TheUnraveledThreads_1.pdf (known re-download duplicate suffix).
 */
const fs = require('fs');
const path = require('path');
const { parseArgs } = require('./lib/cli');
const { getRoot, getCatalogDir } = require('./lib/paths');
const { walkAllPdfs } = require('./lib/embroidery-walk');
const { ensureCatalog, escapeCsv } = require('./lib/actions');
const { loadManifest, saveManifest } = require('./lib/manifest');

const SUFFIX = '_TheUnraveledThreads_1.pdf';

function main() {
  const { dryRun } = parseArgs();
  const root = getRoot();
  ensureCatalog(root);

  const files = walkAllPdfs(root, { skipTop: new Set(['_catalog']) }).filter((f) =>
    f.basename.endsWith(SUFFIX)
  );

  const logPath = path.join(getCatalogDir(root), 'deleted-unraveled-duplicates.csv');
  const header = 'timestamp,rel_path,full_path\n';
  const lines = [header];
  const manifest = loadManifest(root);
  let deleted = 0;

  for (const file of files) {
    lines.push(
      [new Date().toISOString(), file.relPath, file.fullPath].map(escapeCsv).join(',')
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
    `${dryRun ? '[dry-run] ' : ''}Matched ${files.length} file(s) ending with ${SUFFIX}`
  );
  console.log(`Log: ${logPath}`);
  if (dryRun) {
    console.log('No files deleted. Re-run with --apply to delete.');
  } else {
    console.log(`Deleted: ${deleted}`);
  }
}

main();
