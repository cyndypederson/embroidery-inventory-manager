#!/usr/bin/env node
/**
 * Move PDFs from etsy purchases category folders → Embroidery (classified paths).
 * Skips _Duplicates (review separately), _catalog, _Unprocessed, Unsorted.
 * If SHA-256 already exists in Embroidery, removes the etsy copy only.
 */
const fs = require('fs');
const path = require('path');
const { parseArgs } = require('./lib/cli');
const { ETSY_PURCHASES_ROOT, EMBROIDERY_LIBRARY_ROOT, getCatalogDir } = require('./lib/paths');
const { walkAllPdfs } = require('./lib/embroidery-walk');
const { sha256File } = require('./lib/hash');
const { loadManifest, saveManifest } = require('./lib/manifest');
const { mergeEtsyCanonicalInto } = require('./lib/manifest-merge-etsy');
const { moveFile } = require('./lib/fs-move');
const { ensureCatalog, escapeCsv } = require('./lib/actions');
const { resolveTargetRel, isConfidentMove } = require('./lib/classified-folder-move');
const { isLinkOnlyBasename } = require('./lib/paths');

const ETSY_SKIP = new Set([
  '_catalog',
  '_Duplicates',
  '_Unprocessed',
  'Unsorted',
  '_NeedsReview',
]);

function shaInEmbroidery(embManifest, sha256) {
  if (!embManifest.files[sha256]) return null;
  const rel = embManifest.files[sha256].relPath;
  if (rel) return rel;
  for (const [r, h] of Object.entries(embManifest.relByPath || {})) {
    if (h === sha256) return r;
  }
  return null;
}

async function main() {
  const { dryRun } = parseArgs();
  const etsyRoot = ETSY_PURCHASES_ROOT;
  const embRoot = EMBROIDERY_LIBRARY_ROOT;
  console.log(`${dryRun ? '[dry-run] ' : ''}Merge etsy → Embroidery`);
  console.log(`  from: ${etsyRoot}`);
  console.log(`  to:   ${embRoot}`);

  ensureCatalog(embRoot);
  ensureCatalog(etsyRoot);

  const etsyManifest = loadManifest(etsyRoot);
  const embManifest = loadManifest(embRoot);
  mergeEtsyCanonicalInto(embManifest);

  const files = walkAllPdfs(etsyRoot, { skipTop: ETSY_SKIP });
  const logPath = path.join(getCatalogDir(embRoot), 'merge-etsy-to-embroidery.csv');
  const skipPath = path.join(getCatalogDir(embRoot), 'merge-etsy-to-embroidery-skipped.csv');
  const lines = ['timestamp,action,from_etsy,to_embroidery,reason\n'];
  const skips = ['rel_path,skip_reason,target_would_be\n'];

  let moved = 0;
  let removedDup = 0;
  let skipped = 0;

  for (const file of files) {
    if (isLinkOnlyBasename(file.basename)) {
      skipped += 1;
      continue;
    }

    const shaEtsy = etsyManifest.relByPath?.[file.relPath];
    const meta = { ...((shaEtsy && etsyManifest.files[shaEtsy]) || {}) };

    const { targetRel, topCanon } = resolveTargetRel(embRoot, file.basename, meta);
    const check = isConfidentMove({
      basename: file.basename,
      meta,
      targetRel,
      topCanon,
    });

    const sha256 = shaEtsy || (await sha256File(file.fullPath));
    const existingRel = shaInEmbroidery(embManifest, sha256);

    if (existingRel) {
      if (!dryRun) {
        try {
          fs.unlinkSync(file.fullPath);
        } catch (err) {
          skips.push([file.relPath, `unlink-failed:${err.message}`, existingRel].map(escapeCsv).join(',') + '\n');
          skipped += 1;
          continue;
        }
      }
      if (etsyManifest.relByPath) delete etsyManifest.relByPath[file.relPath];
      lines.push(
        [new Date().toISOString(), 'etsy-remove-dup', file.relPath, existingRel, 'sha256-in-embroidery']
          .map(escapeCsv)
          .join(',') + '\n'
      );
      removedDup += 1;
      continue;
    }

    if (!check.ok) {
      skipped += 1;
      skips.push([file.relPath, check.reason, targetRel].map(escapeCsv).join(',') + '\n');
      continue;
    }

    const finalPath = moveFile(embRoot, file.fullPath, path.join(embRoot, targetRel), {
      dryRun,
      sha256,
      action: 'merge-etsy-to-embroidery',
    });
    const toRel = path.relative(embRoot, finalPath).replace(/\\/g, '/');
    lines.push(
      [new Date().toISOString(), 'move', file.relPath, toRel, check.reason].map(escapeCsv).join(',') + '\n'
    );

    delete etsyManifest.relByPath?.[file.relPath];
    embManifest.relByPath[toRel] = sha256;
    embManifest.files[sha256] = {
      ...embManifest.files[sha256],
      ...meta,
      sha256,
      relPath: toRel,
      category: toRel.split('/')[0],
      status: 'sorted',
    };
    moved += 1;
  }

  fs.writeFileSync(logPath, lines.join(''));
  fs.writeFileSync(skipPath, skips.join(''));
  if (!dryRun) {
    saveManifest(etsyRoot, etsyManifest);
    saveManifest(embRoot, embManifest);
  }

  console.log(`Moved to Embroidery: ${moved}`);
  console.log(`Removed etsy copy (already in Embroidery): ${removedDup}`);
  console.log(`Skipped: ${skipped}`);
  console.log(`Log: ${logPath}`);
  if (skipped) console.log(`Skipped log: ${skipPath}`);
  if (dryRun) console.log('No files moved. Re-run with --apply.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
