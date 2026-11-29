#!/usr/bin/env node
/**
 * Move _NeedsReview/ PDFs to category folders when classification is confident.
 */
const fs = require('fs');
const path = require('path');
const { parseArgs } = require('./lib/cli');
const { getRoot, getCatalogDir } = require('./lib/paths');
const { moveFile } = require('./lib/fs-move');
const { ensureCatalog, escapeCsv } = require('./lib/actions');
const { sha256File } = require('./lib/hash');
const { loadManifest, saveManifest } = require('./lib/manifest');
const { mergeEtsyCanonicalInto } = require('./lib/manifest-merge-etsy');
const { resolveTargetRel, isConfidentMove } = require('./lib/classified-folder-move');

const SOURCE_DIR = '_NeedsReview';

async function main() {
  const { dryRun } = parseArgs();
  const root = getRoot();
  const srcDir = path.join(root, SOURCE_DIR);
  ensureCatalog(root);

  if (!fs.existsSync(srcDir)) {
    console.log(`No ${SOURCE_DIR}/ folder.`);
    return;
  }

  const manifest = loadManifest(root);
  mergeEtsyCanonicalInto(manifest);

  const names = fs
    .readdirSync(srcDir)
    .filter((f) => f.toLowerCase().endsWith('.pdf') && !f.startsWith('.'));
  names.sort();

  const logPath = path.join(getCatalogDir(root), 'moved-needs-review.csv');
  const skipPath = path.join(getCatalogDir(root), 'needs-review-left-in-place.csv');
  const lines = ['timestamp,from,to,reason\n'];
  const skips = ['basename,skip_reason,target_would_be\n'];
  let moved = 0;
  let left = 0;

  for (const basename of names) {
    const rel = `${SOURCE_DIR}/${basename}`;
    const sha = manifest.relByPath?.[rel];
    const meta = (sha && manifest.files[sha]) || {};
    const { targetRel, topCanon } = resolveTargetRel(root, basename, meta);
    const check = isConfidentMove({ basename, meta, targetRel, topCanon });

    if (!check.ok) {
      left += 1;
      skips.push([basename, check.reason, targetRel].map(escapeCsv).join(',') + '\n');
      continue;
    }

    const from = path.join(srcDir, basename);
    const sha256 = sha || (await sha256File(from));
    const finalPath = moveFile(root, from, path.join(root, targetRel), {
      dryRun,
      sha256,
      action: 'move-needs-review',
    });
    const toRel = path.relative(root, finalPath).replace(/\\/g, '/');
    lines.push(
      [new Date().toISOString(), rel, toRel, check.reason].map(escapeCsv).join(',') + '\n'
    );
    if (manifest.relByPath) {
      delete manifest.relByPath[rel];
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
    `${dryRun ? '[dry-run] ' : ''}Moved: ${moved}; left in ${SOURCE_DIR}/: ${left}`
  );
  console.log(`Log: ${logPath}`);
  if (left) console.log(`Skipped list: ${skipPath}`);
  if (dryRun) console.log('No files moved. Re-run with --apply to execute.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
