#!/usr/bin/env node
/**
 * Sort PDFs in etsy purchases/Unsorted/ into category folders (Embroidery layout).
 */
const fs = require('fs');
const path = require('path');
const { parseArgs } = require('./lib/cli');
const { getRoot, getCatalogDir } = require('./lib/paths');
const { sha256File } = require('./lib/hash');
const { loadManifest, saveManifest } = require('./lib/manifest');
const { mergeEtsyCanonicalInto } = require('./lib/manifest-merge-etsy');
const { moveFile } = require('./lib/fs-move');
const { ensureCatalog, escapeCsv } = require('./lib/actions');
const { resolveTargetRel, isConfidentMove } = require('./lib/classified-folder-move');
const { isLinkOnlyBasename } = require('./lib/paths');

async function main() {
  const { dryRun } = parseArgs();
  const root = getRoot();
  const unsortedRoot = path.join(root, 'Unsorted');
  console.log(`${dryRun ? '[dry-run] ' : ''}Sort Unsorted inbox: ${unsortedRoot}`);
  ensureCatalog(root);

  if (!fs.existsSync(unsortedRoot)) {
    console.log('No Unsorted folder.');
    return;
  }

  const manifest = loadManifest(root);
  mergeEtsyCanonicalInto(manifest);

  const files = fs
    .readdirSync(unsortedRoot, { withFileTypes: true })
    .filter((e) => e.isFile() && e.name.toLowerCase().endsWith('.pdf'))
    .map((e) => ({
      fullPath: path.join(unsortedRoot, e.name),
      basename: e.name,
      relPath: path.join('Unsorted', e.name).replace(/\\/g, '/'),
    }));

  const logPath = path.join(getCatalogDir(root), 'sort-unsorted-inbox.csv');
  const skipPath = path.join(getCatalogDir(root), 'sort-unsorted-inbox-skipped.csv');
  const lines = ['timestamp,from,to,reason\n'];
  const skips = ['rel_path,skip_reason,target_would_be\n'];

  let moved = 0;
  let skipped = 0;

  for (const file of files) {
    if (isLinkOnlyBasename(file.basename)) {
      skipped += 1;
      continue;
    }

    const sha = manifest.relByPath?.[file.relPath];
    const meta = (sha && manifest.files[sha]) || {};
    const { targetRel, topCanon } = resolveTargetRel(root, file.basename, meta);
    const check = isConfidentMove({
      basename: file.basename,
      meta,
      targetRel,
      topCanon,
    });

    if (!check.ok) {
      skipped += 1;
      skips.push([file.relPath, check.reason, targetRel].map(escapeCsv).join(',') + '\n');
      continue;
    }

    const sha256 = sha || (await sha256File(file.fullPath));
    const finalPath = moveFile(root, file.fullPath, path.join(root, targetRel), {
      dryRun,
      sha256,
      action: 'sort-unsorted-inbox',
    });
    const toRel = path.relative(root, finalPath).replace(/\\/g, '/');
    lines.push(
      [new Date().toISOString(), file.relPath, toRel, check.reason].map(escapeCsv).join(',') + '\n'
    );
    if (manifest.relByPath) {
      delete manifest.relByPath[file.relPath];
      manifest.relByPath[toRel] = sha256;
    }
    manifest.files[sha256] = {
      ...manifest.files[sha256],
      sha256,
      relPath: toRel,
      category: toRel.split('/')[0],
      status: 'sorted',
    };
    moved += 1;
  }

  fs.writeFileSync(logPath, lines.join(''));
  fs.writeFileSync(skipPath, skips.join(''));
  if (!dryRun) saveManifest(root, manifest);

  console.log(`Done. moved=${moved} skipped=${skipped} remaining≈${files.length - moved}`);
  console.log(`Log: ${logPath}`);
  if (skipped) console.log(`Skipped: ${skipPath}`);
  if (dryRun) console.log('No files moved. Re-run with --apply to execute.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
