#!/usr/bin/env node
/**
 * Delete PDFs in etsy purchases/_Duplicates/ when SHA-256 matches a file in Embroidery.
 */
const fs = require('fs');
const path = require('path');
const { parseArgs } = require('./lib/cli');
const { ETSY_PURCHASES_ROOT, EMBROIDERY_LIBRARY_ROOT, getCatalogDir } = require('./lib/paths');
const { sha256File } = require('./lib/hash');
const { loadManifest, saveManifest } = require('./lib/manifest');
const { ensureCatalog, escapeCsv } = require('./lib/actions');

async function main() {
  const { dryRun } = parseArgs();
  const dupDir = path.join(ETSY_PURCHASES_ROOT, '_Duplicates');
  console.log(`${dryRun ? '[dry-run] ' : ''}Delete exact Embroidery duplicates in: ${dupDir}`);

  if (!fs.existsSync(dupDir)) {
    console.log('No _Duplicates folder.');
    return;
  }

  ensureCatalog(ETSY_PURCHASES_ROOT);
  const embManifest = loadManifest(EMBROIDERY_LIBRARY_ROOT);
  const embHashes = new Set(Object.keys(embManifest.files || {}));
  const etsyManifest = loadManifest(ETSY_PURCHASES_ROOT);

  const logPath = path.join(getCatalogDir(ETSY_PURCHASES_ROOT), 'deleted-duplicates-exact-match.csv');
  const lines = ['timestamp,basename,sha256,embroidery_rel\n'];

  const pdfs = fs
    .readdirSync(dupDir)
    .filter((f) => f.toLowerCase().endsWith('.pdf') && !f.startsWith('._'));

  let deleted = 0;
  let kept = 0;

  for (const basename of pdfs) {
    const full = path.join(dupDir, basename);
    const sha256 = await sha256File(full);
    if (!embHashes.has(sha256)) {
      kept += 1;
      continue;
    }
    const embRel =
      embManifest.files[sha256]?.relPath ||
      Object.entries(embManifest.relByPath || {}).find(([, h]) => h === sha256)?.[0] ||
      '';
    lines.push([new Date().toISOString(), basename, sha256, embRel].map(escapeCsv).join(',') + '\n');

    if (!dryRun) {
      fs.unlinkSync(full);
      const rel = `_Duplicates/${basename}`;
      if (etsyManifest.relByPath?.[rel]) delete etsyManifest.relByPath[rel];
    }
    deleted += 1;
  }

  fs.writeFileSync(logPath, lines.join(''));
  if (!dryRun) saveManifest(ETSY_PURCHASES_ROOT, etsyManifest);

  console.log(`Deleted: ${deleted}  Kept (no Embroidery match): ${kept}`);
  console.log(`Log: ${logPath}`);
  if (dryRun) console.log('No files deleted. Re-run with --apply.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
