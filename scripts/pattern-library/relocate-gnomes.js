#!/usr/bin/env node
/**
 * 1) Fix gnomes already in Embroidery (non-holiday → Fantasy & Gothic).
 * 2) Move gnome PDFs from etsy purchases → Embroidery at gnomeTargetTopFolder().
 */
const fs = require('fs');
const path = require('path');
const { parseArgs } = require('./lib/cli');
const { EMBROIDERY_LIBRARY_ROOT, ETSY_PURCHASES_ROOT, getCatalogDir } = require('./lib/paths');
const { walkAllPdfs } = require('./lib/embroidery-walk');
const { sha256File } = require('./lib/hash');
const { loadManifest, saveManifest } = require('./lib/manifest');
const { moveFile } = require('./lib/fs-move');
const { ensureCatalog, escapeCsv } = require('./lib/actions');
const { isGnomePattern, gnomeTargetTopFolder } = require('./lib/gnome-match');

const ETSY_SKIP = new Set(['_catalog', 'Whole shop', '_Unprocessed']);

async function relocateInRoot(root, { dryRun, logLines, label }) {
  ensureCatalog(root);
  const manifest = loadManifest(root);
  const skipTop = new Set(['_catalog', 'duplicate', '_NeedsReview', 'Whole shop']);
  const files = walkAllPdfs(root, { skipTop });

  let moved = 0;
  for (const file of files) {
    const sha = manifest.relByPath?.[file.relPath];
    const meta = (sha && manifest.files[sha]) || {};
    const fields = {
      basename: file.basename,
      canonicalRelPath: meta.canonicalRelPath,
      displayName: meta.displayName,
    };
    const targetTop = gnomeTargetTopFolder(fields);
    if (!targetTop) continue;

    const currentTop = file.relPath.split('/')[0];
    const targetRel = path.join(targetTop, file.basename).replace(/\\/g, '/');
    if (file.relPath === targetRel) continue;

    const sha256 = sha || (await sha256File(file.fullPath));
    const finalPath = moveFile(root, file.fullPath, path.join(root, targetRel), {
      dryRun,
      sha256,
      action: 'relocate-gnome-embroidery',
    });
    const toRel = path.relative(root, finalPath).replace(/\\/g, '/');
    logLines.push(
      [label, file.relPath, toRel, `${currentTop}->${targetTop}`].map(escapeCsv).join(',') + '\n'
    );
    if (manifest.relByPath) {
      delete manifest.relByPath[file.relPath];
      manifest.relByPath[toRel] = sha256;
    }
    manifest.files[sha256] = {
      ...manifest.files[sha256],
      sha256,
      relPath: toRel,
      category: targetTop,
      status: 'sorted',
    };
    moved += 1;
  }
  if (!dryRun) saveManifest(root, manifest);
  return moved;
}

async function moveEtsyGnomesToEmbroidery({ dryRun, logLines }) {
  const etsyRoot = ETSY_PURCHASES_ROOT;
  const embRoot = EMBROIDERY_LIBRARY_ROOT;
  ensureCatalog(embRoot);
  const etsyManifest = loadManifest(etsyRoot);
  const embManifest = loadManifest(embRoot);

  const files = walkAllPdfs(etsyRoot, { skipTop: ETSY_SKIP });
  let moved = 0;

  for (const file of files) {
    const sha = etsyManifest.relByPath?.[file.relPath];
    const meta = (sha && etsyManifest.files[sha]) || {};
    const fields = {
      basename: file.basename,
      canonicalRelPath: meta.canonicalRelPath,
      displayName: meta.displayName,
    };
    if (!isGnomePattern(fields)) continue;

    const targetTop = gnomeTargetTopFolder(fields);
    if (!targetTop) continue;

    const targetRel = path.join(targetTop, file.basename).replace(/\\/g, '/');
    const sha256 = sha || (await sha256File(file.fullPath));

    const existingInEmb = Object.entries(embManifest.relByPath || {}).find(([, h]) => h === sha256);
    if (existingInEmb) {
      if (!dryRun) fs.unlinkSync(file.fullPath);
      delete etsyManifest.relByPath[file.relPath];
      logLines.push(
        ['etsy-dedupe', file.relPath, existingInEmb[0], 'sha256-exists-in-embroidery']
          .map(escapeCsv)
          .join(',') + '\n'
      );
      moved += 1;
      continue;
    }

    const finalPath = moveFile(embRoot, file.fullPath, path.join(embRoot, targetRel), {
      dryRun,
      sha256,
      action: 'relocate-gnome-from-etsy',
    });
    const toRel = path.relative(embRoot, finalPath).replace(/\\/g, '/');
    logLines.push(
      ['etsy->embroidery', file.relPath, toRel, targetTop].map(escapeCsv).join(',') + '\n'
    );

    delete etsyManifest.relByPath[file.relPath];
    embManifest.relByPath[toRel] = sha256;
    embManifest.files[sha256] = {
      ...embManifest.files[sha256],
      ...meta,
      sha256,
      relPath: toRel,
      category: targetTop,
      status: 'sorted',
    };
    moved += 1;
  }

  if (!dryRun) {
    saveManifest(etsyRoot, etsyManifest);
    saveManifest(embRoot, embManifest);
  }
  return moved;
}

async function main() {
  const { dryRun } = parseArgs();
  console.log(`${dryRun ? '[dry-run] ' : ''}Relocate gnomes (Embroidery fix + etsy → Embroidery)`);

  const logPath = path.join(getCatalogDir(EMBROIDERY_LIBRARY_ROOT), 'relocate-gnomes.csv');
  const logLines = ['source,from,to,note\n'];

  const embMoved = await relocateInRoot(EMBROIDERY_LIBRARY_ROOT, {
    dryRun,
    logLines,
    label: 'embroidery-fix',
  });
  const etsyMoved = await moveEtsyGnomesToEmbroidery({ dryRun, logLines });

  fs.writeFileSync(logPath, logLines.join(''));
  console.log(`Embroidery re-sorted: ${embMoved} gnome(s)`);
  console.log(`Etsy → Embroidery: ${etsyMoved} gnome(s)`);
  console.log(`Log: ${logPath}`);
  if (dryRun) console.log('No files moved. Re-run with --apply.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
