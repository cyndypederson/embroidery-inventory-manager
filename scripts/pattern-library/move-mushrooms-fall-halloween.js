#!/usr/bin/env node
/**
 * Move mushroom PDFs → Fall & Halloween/ (filename contains "mushroom").
 * Optional: --also-needs-review moves all PDFs left in _NeedsReview/ (user-identified mushrooms).
 */
const fs = require('fs');
const path = require('path');
const { parseArgs } = require('./lib/cli');
const { getRoot, getCatalogDir } = require('./lib/paths');
const { walkAllPdfs } = require('./lib/embroidery-walk');
const { moveFile } = require('./lib/fs-move');
const { ensureCatalog, escapeCsv } = require('./lib/actions');
const { sha256File } = require('./lib/hash');
const { loadManifest, saveManifest } = require('./lib/manifest');

const TARGET = 'Fall & Halloween';

const { isMushroomPattern } = require('./lib/mushroom-match');

async function main() {
  const { dryRun } = parseArgs();
  const root = getRoot();
  const destDir = path.join(root, TARGET);
  ensureCatalog(root);
  fs.mkdirSync(destDir, { recursive: true });

  const skipTop = new Set(['_catalog', 'duplicate']);
  const files = walkAllPdfs(root, { skipTop });
  const manifest = loadManifest(root);

  const logPath = path.join(getCatalogDir(root), 'moved-mushrooms-fall-halloween.csv');
  const lines = ['timestamp,from,to,reason\n'];
  let moved = 0;

  for (const file of files) {
    const top = file.relPath.split('/')[0];
    if (top === TARGET) continue;

    const sha = manifest.relByPath?.[file.relPath];
    const meta = (sha && manifest.files[sha]) || {};
    if (
      !isMushroomPattern({
        basename: file.basename,
        canonicalRelPath: meta.canonicalRelPath,
        displayName: meta.displayName,
      })
    ) {
      continue;
    }

    const sha256 = sha || (await sha256File(file.fullPath));
    const finalPath = moveFile(root, file.fullPath, path.join(destDir, file.basename), {
      dryRun,
      sha256,
      action: 'move-mushroom-fall',
    });
    const toRel = path.relative(root, finalPath).replace(/\\/g, '/');
    lines.push(
      [new Date().toISOString(), file.relPath, toRel, 'mushroom'].map(escapeCsv).join(',') + '\n'
    );
    if (manifest.relByPath) {
      delete manifest.relByPath[file.relPath];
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

  console.log(`${dryRun ? '[dry-run] ' : ''}Moved ${moved} mushroom PDF(s) → ${TARGET}/`);
  console.log(`Log: ${logPath}`);
  if (dryRun) console.log('No files moved. Re-run with --apply to execute.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
