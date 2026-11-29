#!/usr/bin/env node
/**
 * Rename unclear PDF names inside category folders (PDF text + SKU hints).
 */
const path = require('path');
const { parseArgs } = require('./lib/cli');
const { getRoot } = require('./lib/paths');
const { walkAllPdfs } = require('./lib/embroidery-walk');
const { isUnclearFilename } = require('./lib/keywords');
const { sha256File } = require('./lib/hash');
const { loadManifest, saveManifest, upsertFile } = require('./lib/manifest');
const { moveFile } = require('./lib/fs-move');
const { ensureCatalog } = require('./lib/actions');

async function main() {
  const argv = process.argv.slice(2);
  const { dryRun } = parseArgs();
  const catIdx = argv.indexOf('--category');
  const categoryFilter = catIdx !== -1 && argv[catIdx + 1] ? argv[catIdx + 1] : null;

  const root = getRoot();
  console.log(`${dryRun ? '[dry-run] ' : ''}Rename opaque PDFs: ${root}`);
  ensureCatalog(root);

  const skipTop = new Set(['_catalog', 'duplicate', '_NeedsReview']);
  let files = walkAllPdfs(root, { skipTop });
  if (categoryFilter) {
    files = files.filter((f) => f.relPath.split('/')[0] === categoryFilter);
  }
  files = files.filter((f) => {
    const stem = path.basename(f.basename, path.extname(f.basename));
    return isUnclearFilename(stem);
  });

  const { classifyFile: classifyOne } = require('./classify-rename');
  const manifest = loadManifest(root);
  let renamed = 0;
  let review = 0;

  for (const file of files) {
    const sha256 = await sha256File(file.fullPath);
    const result = await classifyOne(file, root, dryRun);
    let destPath = file.fullPath;

    if (result.needsReview) {
      review += 1;
      const reviewDest = path.join(root, '_NeedsReview', file.basename);
      if (file.relPath.split(path.sep)[0] !== '_NeedsReview') {
        destPath = moveFile(root, file.fullPath, reviewDest, {
          dryRun,
          sha256,
          action: 'needs-review-opaque',
        });
      }
    } else if (
      result.confidence === 'high' &&
      result.finalName &&
      result.finalName !== file.basename
    ) {
      renamed += 1;
      destPath = moveFile(root, file.fullPath, path.join(path.dirname(file.fullPath), result.finalName), {
        dryRun,
        sha256,
        action: 'rename-opaque',
      });
    }

    upsertFile(manifest, sha256, {
      relPath: path.relative(root, destPath).replace(/\\/g, '/'),
      category: result.category,
      proposedName: result.proposedName,
      confidence: result.confidence,
      status: result.needsReview ? 'needs_review' : 'classified',
    });
  }

  if (!dryRun) saveManifest(root, manifest);
  console.log(`Opaque candidates: ${files.length}; renamed: ${renamed}; needs review: ${review}`);
  if (dryRun) console.log('No files moved. Re-run with --apply to execute.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
