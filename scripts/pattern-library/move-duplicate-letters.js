#!/usr/bin/env node
/**
 * Move alphabet-letter PDFs from duplicate/ → Letters/
 * (e.g. Christmas_A_TheUnraveledThreads.pdf, Floral_B_TheUnraveledThreads.pdf).
 */
const fs = require('fs');
const path = require('path');
const { parseArgs } = require('./lib/cli');
const { getRoot, getCatalogDir } = require('./lib/paths');
const { moveFile } = require('./lib/fs-move');
const { ensureCatalog, escapeCsv } = require('./lib/actions');
const { sha256File } = require('./lib/hash');
const { loadManifest, saveManifest } = require('./lib/manifest');
const { isAlphabeticLetterBasename } = require('./lib/letter-patterns');

async function main() {
  const { dryRun } = parseArgs();
  const root = getRoot();
  const dupDir = path.join(root, 'duplicate');
  const lettersDir = path.join(root, 'Letters');
  ensureCatalog(root);

  if (!fs.existsSync(dupDir)) {
    console.log('No duplicate/ folder.');
    return;
  }

  const names = fs
    .readdirSync(dupDir)
    .filter((f) => f.toLowerCase().endsWith('.pdf') && isAlphabeticLetterBasename(f));
  names.sort();

  const manifest = loadManifest(root);
  const logPath = path.join(getCatalogDir(root), 'moved-duplicate-letters.csv');
  const lines = ['timestamp,from,to\n'];
  let moved = 0;

  for (const basename of names) {
    const from = path.join(dupDir, basename);
    const to = path.join(lettersDir, basename);
    const sha256 = await sha256File(from);
    const finalPath = moveFile(root, from, to, {
      dryRun,
      sha256,
      action: 'move-duplicate-letter',
    });
    const fromRel = `duplicate/${basename}`;
    const toRel = path.relative(root, finalPath).replace(/\\/g, '/');
    lines.push(
      [new Date().toISOString(), fromRel, toRel].map(escapeCsv).join(',') + '\n'
    );
    if (manifest.relByPath) {
      delete manifest.relByPath[fromRel];
      manifest.relByPath[toRel] = sha256;
    }
    upsert(manifest, sha256, toRel);
    moved += 1;
  }

  fs.writeFileSync(logPath, lines.join(''));
  if (!dryRun) saveManifest(root, manifest);

  console.log(
    `${dryRun ? '[dry-run] ' : ''}Alphabetic letter PDFs in duplicate/: ${names.length}; moved: ${moved}`
  );
  console.log(`Log: ${logPath}`);
  if (dryRun) console.log('No files moved. Re-run with --apply to execute.');
}

function upsert(manifest, sha256, relPath) {
  manifest.files[sha256] = {
    ...manifest.files[sha256],
    sha256,
    relPath,
    category: 'Letters',
    status: 'sorted',
  };
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
