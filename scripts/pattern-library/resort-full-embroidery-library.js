#!/usr/bin/env node
/**
 * Resort entire Embroidery library: confident category + Animals subfolders.
 */
const fs = require('fs');
const path = require('path');
const { parseArgs } = require('./lib/cli');
const { getRoot, getCatalogDir } = require('./lib/paths');
const { walkAllPdfs } = require('./lib/embroidery-walk');
const { sha256File } = require('./lib/hash');
const { loadManifest, saveManifest } = require('./lib/manifest');
const { mergeEtsyCanonicalInto } = require('./lib/manifest-merge-etsy');
const { moveFile } = require('./lib/fs-move');
const { ensureCatalog, escapeCsv } = require('./lib/actions');
const { resolveTargetRel, isConfidentMove } = require('./lib/classified-folder-move');
const { isLinkOnlyBasename } = require('./lib/paths');

const SKIP_TOP = new Set(['_catalog', 'duplicate', '_NeedsReview', 'Whole shop']);

async function main() {
  const argv = process.argv.slice(2);
  const { dryRun } = parseArgs();
  const catIdx = argv.indexOf('--category');
  const categoryFilter = catIdx !== -1 && argv[catIdx + 1] ? argv[catIdx + 1] : null;

  const root = getRoot();
  console.log(`${dryRun ? '[dry-run] ' : ''}Full library resort: ${root}`);
  if (categoryFilter) console.log(`  filter: ${categoryFilter}`);
  ensureCatalog(root);

  const manifest = loadManifest(root);
  mergeEtsyCanonicalInto(manifest);

  let files = walkAllPdfs(root, { skipTop: SKIP_TOP });
  if (categoryFilter) {
    files = files.filter((f) => f.relPath.split('/')[0] === categoryFilter);
  }

  const logPath = path.join(getCatalogDir(root), 'resort-full-library.csv');
  const skipPath = path.join(getCatalogDir(root), 'resort-full-library-skipped.csv');
  const lines = ['timestamp,from,to,reason\n'];
  const skips = ['rel_path,skip_reason,target_would_be\n'];

  let moved = 0;
  let same = 0;
  let skipped = 0;
  let i = 0;

  for (const file of files) {
    i += 1;
    if (i % 500 === 0) console.log(`  … ${i}/${files.length} (moved ${moved})`);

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

    const current = file.relPath.replace(/\\/g, '/');
    if (current === targetRel) {
      same += 1;
      continue;
    }

    if (!check.ok) {
      skipped += 1;
      skips.push([current, check.reason, targetRel].map(escapeCsv).join(',') + '\n');
      continue;
    }

    const sha256 = sha || (await sha256File(file.fullPath));
    const finalPath = moveFile(root, file.fullPath, path.join(root, targetRel), {
      dryRun,
      sha256,
      action: 'resort-full-library',
    });
    const toRel = path.relative(root, finalPath).replace(/\\/g, '/');
    lines.push(
      [new Date().toISOString(), current, toRel, check.reason].map(escapeCsv).join(',') + '\n'
    );
    if (manifest.relByPath) {
      delete manifest.relByPath[current];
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

  console.log(
    `Done. moved=${moved} unchanged=${same} skipped=${skipped} (ambiguous/unsure/link)`
  );
  console.log(`Log: ${logPath}`);
  if (skipped) console.log(`Skipped: ${skipPath}`);
  if (dryRun) console.log('No files moved. Re-run with --apply to execute.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
