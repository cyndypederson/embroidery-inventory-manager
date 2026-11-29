#!/usr/bin/env node
/**
 * Move remaining duplicate/ PDFs when category is confident (canonical top or clear classifier).
 * Leaves file in duplicate/ when ambiguous or target is Unsorted/Misc.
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

async function main() {
  const { dryRun } = parseArgs();
  const root = getRoot();
  const dupDir = path.join(root, 'duplicate');
  ensureCatalog(root);

  if (!fs.existsSync(dupDir)) {
    console.log('No duplicate/ folder.');
    return;
  }

  const manifest = loadManifest(root);
  mergeEtsyCanonicalInto(manifest);

  const names = fs
    .readdirSync(dupDir)
    .filter((f) => f.toLowerCase().endsWith('.pdf') && !f.startsWith('.'));
  names.sort();

  const logPath = path.join(getCatalogDir(root), 'moved-duplicate-remaining.csv');
  const skipPath = path.join(getCatalogDir(root), 'duplicate-left-in-place.csv');
  const lines = ['timestamp,from,to,reason\n'];
  const skips = ['basename,skip_reason,target_would_be\n'];
  let moved = 0;
  let left = 0;

  for (const basename of names) {
    const rel = `duplicate/${basename}`;
    const sha = manifest.relByPath?.[rel];
    const meta = (sha && manifest.files[sha]) || {};
    const { targetRel, topCanon } = resolveTargetRel(root, basename, meta);
    const check = isConfidentMove({ basename, meta, targetRel, topCanon });

    if (!check.ok) {
      left += 1;
      skips.push([basename, check.reason, targetRel].map(escapeCsv).join(',') + '\n');
      continue;
    }

    const from = path.join(dupDir, basename);
    const sha256 = sha || (await sha256File(from));
    const finalPath = moveFile(root, from, path.join(root, targetRel), {
      dryRun,
      sha256,
      action: 'move-duplicate-remaining',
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
    `${dryRun ? '[dry-run] ' : ''}Moved: ${moved}; left in duplicate/: ${left}`
  );
  console.log(`Log: ${logPath}`);
  if (left) console.log(`Skipped list: ${skipPath}`);
  if (dryRun) console.log('No files moved. Re-run with --apply to execute.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
