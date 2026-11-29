#!/usr/bin/env node
/**
 * Move jewelry PDFs from duplicate/ → Jewelry/ (canonical path, filename, PDF text).
 */
const fs = require('fs');
const path = require('path');
const { parseArgs } = require('./lib/cli');
const { getRoot, getCatalogDir } = require('./lib/paths');
const { moveFile } = require('./lib/fs-move');
const { ensureCatalog, escapeCsv } = require('./lib/actions');
const { sha256File } = require('./lib/hash');
const { loadManifest, saveManifest } = require('./lib/manifest');
const { isJewelryPattern, canonicalIsJewelry } = require('./lib/jewelry-patterns');
const { textSuggestsJewelry } = require('./lib/jewelry-text');
const { extractPdfText } = require('./lib/pdf-text');

const CANON_JEWELRY =
  /\/Jewelry\/|JEWELRY EMBROIDERY|KEYCHAIN PATTERNS|EARRING PATTERNS|PENDANT|NECKLACE|BARRETTE|HAIR.?CLIP|LOCKET COLLECTION|CHRISTMAS STOCKING PENDANT|MINI VAN KEYCHAIN/i;

function isJewelryDuplicate({ basename, canonicalRelPath, pdfText }) {
  if (isJewelryPattern({ basename, canonicalRelPath })) return true;
  if (canonicalRelPath && CANON_JEWELRY.test(canonicalRelPath.replace(/\\/g, '/'))) return true;
  if (textSuggestsJewelry(pdfText)) return true;
  return false;
}

async function main() {
  const { dryRun } = parseArgs();
  const root = getRoot();
  const dupDir = path.join(root, 'duplicate');
  const jewelryDir = path.join(root, 'Jewelry');
  ensureCatalog(root);
  fs.mkdirSync(jewelryDir, { recursive: true });

  if (!fs.existsSync(dupDir)) {
    console.log('No duplicate/ folder.');
    return;
  }

  const manifest = loadManifest(root);
  const names = fs
    .readdirSync(dupDir)
    .filter((f) => f.toLowerCase().endsWith('.pdf') && !f.startsWith('.'));
  names.sort();

  const logPath = path.join(getCatalogDir(root), 'moved-duplicate-jewelry.csv');
  const lines = ['timestamp,from,to,reason\n'];
  let moved = 0;
  let scanned = 0;

  for (const basename of names) {
    scanned += 1;
    if (scanned % 50 === 0) console.log(`  scanned ${scanned}/${names.length}...`);

    const rel = `duplicate/${basename}`;
    const sha = manifest.relByPath?.[rel];
    const meta = (sha && manifest.files[sha]) || {};
    const canonicalRelPath = meta.canonicalRelPath || '';

    let pdfText = '';
    if (!isJewelryPattern({ basename, canonicalRelPath }) && !CANON_JEWELRY.test(canonicalRelPath)) {
      pdfText = await extractPdfText(path.join(dupDir, basename), 1);
    }

    if (!isJewelryDuplicate({ basename, canonicalRelPath, pdfText })) continue;

    const reason = canonicalIsJewelry(canonicalRelPath)
      ? 'canonical'
      : isJewelryPattern({ basename, canonicalRelPath })
        ? 'filename'
        : 'pdf_text';

    const from = path.join(dupDir, basename);
    const sha256 = sha || (await sha256File(from));
    const finalPath = moveFile(root, from, path.join(jewelryDir, basename), {
      dryRun,
      sha256,
      action: 'move-duplicate-jewelry',
    });
    const toRel = path.relative(root, finalPath).replace(/\\/g, '/');
    lines.push(
      [new Date().toISOString(), rel, toRel, reason].map(escapeCsv).join(',') + '\n'
    );
    if (manifest.relByPath) {
      delete manifest.relByPath[rel];
      manifest.relByPath[toRel] = sha256;
    }
    manifest.files[sha256] = {
      ...manifest.files[sha256],
      sha256,
      relPath: toRel,
      category: 'Jewelry',
      status: 'sorted',
    };
    moved += 1;
  }

  fs.writeFileSync(logPath, lines.join(''));
  if (!dryRun) saveManifest(root, manifest);

  console.log(
    `${dryRun ? '[dry-run] ' : ''}Scanned ${names.length} duplicate PDF(s); jewelry moves: ${moved}`
  );
  console.log(`Log: ${logPath}`);
  if (dryRun) console.log('No files moved. Re-run with --apply to execute.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
