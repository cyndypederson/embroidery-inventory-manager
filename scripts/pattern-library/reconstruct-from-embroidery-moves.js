#!/usr/bin/env node
/**
 * Reconstruct Embroidery → etsy purchases moves when the Oct 4 actions.csv is gone.
 * Uses Oct 10 PATTERN-INVENTORY (embroidery layout) + documented consolidate/sort steps.
 */
const fs = require('fs');
const path = require('path');
const { classifyCategory } = require('./lib/keywords');
const { escapeCsv } = require('./lib/actions');
const { EMBROIDERY_LIBRARY_ROOT, ETSY_PURCHASES_ROOT } = require('./lib/paths');
const { loadManifest } = require('./lib/manifest');
const { normalizeDisplayName, ensurePdfExtension } = require('./lib/naming');

const INVENTORY =
  process.env.PATTERN_INVENTORY_CSV ||
  path.join(__dirname, '../../data/pattern-inventory.csv');
const OUT =
  process.env.OUT_CSV ||
  path.join(EMBROIDERY_LIBRARY_ROOT, '_catalog/from-embroidery-moves-reconstructed.csv');

const STAGING = '_Unprocessed/from-embroidery-folder';
const CONSOLIDATE_AT = '2026-10-03T00:00:00.000Z';
const SORT_AT = '2026-10-04T00:00:00.000Z';

function destBasename(fileName) {
  const stem = path.basename(fileName, path.extname(fileName));
  if (stem.includes(' ') || /\s\(\d+\)/.test(stem)) {
    return ensurePdfExtension(normalizeDisplayName(stem));
  }
  return fileName;
}

function parseCsvLine(line) {
  const out = [];
  let cur = '';
  let inQ = false;
  for (let i = 0; i < line.length; i += 1) {
    const c = line[i];
    if (inQ) {
      if (c === '"' && line[i + 1] === '"') {
        cur += '"';
        i += 1;
      } else if (c === '"') inQ = false;
      else cur += c;
    } else if (c === '"') inQ = true;
    else if (c === ',') {
      out.push(cur);
      cur = '';
    } else cur += c;
  }
  out.push(cur);
  return out;
}

function loadInventory(csvPath) {
  const lines = fs.readFileSync(csvPath, 'utf8').trim().split('\n');
  const header = parseCsvLine(lines[0]);
  const idx = Object.fromEntries(header.map((h, i) => [h, i]));
  const rows = [];
  for (let i = 1; i < lines.length; i += 1) {
    const cols = parseCsvLine(lines[i]);
    rows.push({
      source_library: cols[idx.source_library],
      rel_path: cols[idx.rel_path],
      file_name: cols[idx.file_name],
      sha256: cols[idx.sha256],
    });
  }
  return rows;
}

function main() {
  const embroideryRows = loadInventory(INVENTORY).filter(
    (r) => r.source_library === 'embroidery' && r.rel_path
  );

  let manifest = { files: {} };
  try {
    manifest = loadManifest(EMBROIDERY_LIBRARY_ROOT);
  } catch {
    /* optional */
  }

  const header = [
    'phase',
    'estimated_timestamp',
    'action',
    'from_path',
    'to_path',
    'sha256',
    'file_name',
    'current_embroidery_rel_path',
    'notes',
  ].join(',');

  const lines = [header];

  for (const row of embroideryRows) {
    const rel = row.rel_path.replace(/\\/g, '/');
    const sha = row.sha256 || '';
    const fileName = row.file_name || path.basename(rel);
    const embFrom = path.join(EMBROIDERY_LIBRARY_ROOT, rel);
    const stagingTo = path.join(ETSY_PURCHASES_ROOT, STAGING, rel);
    const current = manifest.files[sha]?.relPath || '';

    lines.push(
      [
        'consolidate',
        CONSOLIDATE_AT,
        'move',
        embFrom,
        stagingTo,
        sha,
        fileName,
        current,
        'Reconstructed; original etsy _catalog/actions.csv not found (~5091 PDFs per Oct 3 session)',
      ]
        .map(escapeCsv)
        .join(',')
    );

    const category = classifyCategory(fileName);
    const destName = destBasename(fileName);
    const sortFrom = stagingTo;
    const sortTo = path.join(ETSY_PURCHASES_ROOT, category, destName);

    lines.push(
      [
        'sort-from-staging',
        SORT_AT,
        'sort',
        sortFrom,
        sortTo,
        sha,
        fileName,
        current,
        'Reconstructed via classifyCategory (Oct 4 ~4651 sorts; may differ if manifest category was used)',
      ]
        .map(escapeCsv)
        .join(',')
    );
  }

  fs.writeFileSync(OUT, `${lines.join('\n')}\n`);
  console.log(`Wrote ${embroideryRows.length} files × 2 phases → ${OUT}`);
  console.log(`Rows: ${lines.length - 1} (excl. header)`);
}

main();
