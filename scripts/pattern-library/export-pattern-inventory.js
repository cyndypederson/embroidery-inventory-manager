#!/usr/bin/env node
/**
 * Export every PDF in the Etsy pattern library to CSV for matching against Etsy purchase exports.
 * Primary output: Embroidery project data/pattern-inventory.csv (working copy).
 */
const fs = require('fs');
const path = require('path');
const { parseArgs } = require('./lib/cli');
const {
  getRoot,
  getCatalogDir,
  CATEGORY_FOLDERS,
  META_FOLDERS,
} = require('./lib/paths');
const { loadManifest } = require('./lib/manifest');
const { toSnakeCase } = require('./lib/naming');
const { escapeCsv } = require('./lib/actions');

const PROJECT_ROOT = path.resolve(__dirname, '../..');
const DEFAULT_OUT = path.join(PROJECT_ROOT, 'data', 'pattern-inventory.csv');
const SKIP_TOP = new Set(['_catalog']);

function collapseSnake(snake) {
  return String(snake || '').replace(/_/g, '');
}

function walkPdfs(rootDir) {
  const results = [];
  function walk(current, relBase = '') {
    let entries;
    try {
      entries = fs.readdirSync(current, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (entry.name === '.DS_Store') continue;
      const rel = relBase ? path.join(relBase, entry.name) : entry.name;
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) {
        const top = rel.split(path.sep)[0];
        if (SKIP_TOP.has(top)) continue;
        walk(full, rel);
      } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.pdf')) {
        if (entry.name.startsWith('._')) continue;
        if (rel.includes('__MACOSX')) continue;
        const stat = fs.statSync(full);
        results.push({
          fullPath: full,
          relPath: rel.replace(/\\/g, '/'),
          basename: entry.name,
          size: stat.size,
          mtimeMs: stat.mtimeMs,
        });
      }
    }
  }
  walk(rootDir);
  return results;
}

function walkWorkingPdfs(workingRoot) {
  if (!fs.existsSync(workingRoot)) return [];
  return walkPdfs(workingRoot).map((f) => ({
    ...f,
    relPath: path.join(path.basename(workingRoot), f.relPath).replace(/\\/g, '/'),
  }));
}

function loadManifestByRel(root) {
  const manifest = loadManifest(root);
  const byRel = new Map();
  for (const meta of Object.values(manifest.files || {})) {
    if (!meta || typeof meta !== 'object') continue;
    const rel = (meta.relPath || meta.finalPath || '').replace(/\\/g, '/');
    if (rel) byRel.set(rel, meta);
  }
  for (const [rel, sha] of Object.entries(manifest.relByPath || {})) {
    if (!byRel.has(rel)) {
      byRel.set(rel, manifest.files[sha] || { sha256: sha });
    }
  }
  return { byRel, manifestUpdatedAt: manifest.updatedAt || '' };
}

function categoryFolder(relPath) {
  const first = relPath.split('/')[0];
  if (CATEGORY_FOLDERS.includes(first)) return first;
  if (META_FOLDERS.includes(first)) return first;
  if (first === 'Whole shop') return 'Whole shop';
  return first || '(library root)';
}

function suffixFlags(basename) {
  return {
    macos_redownload: /\s\(\d+\)\.pdf$/i.test(basename) ? 'yes' : 'no',
    underscore_number: /_\d+\.pdf$/i.test(basename) ? 'yes' : 'no',
  };
}

function buildRow(file, sourceLibrary, libraryRoot, byRel) {
  const stem = path.basename(file.basename, path.extname(file.basename));
  const meta = byRel.get(file.relPath) || {};
  const label = meta.displayName || stem;
  const matchSnake = toSnakeCase(label) || toSnakeCase(stem);
  const flags = suffixFlags(file.basename);

  return {
    source_library: sourceLibrary,
    library_root: libraryRoot,
    rel_path: file.relPath,
    category_folder: categoryFolder(file.relPath),
    file_name: file.basename,
    stem,
    match_snake: matchSnake,
    match_collapsed: collapseSnake(matchSnake),
    display_name: meta.displayName || '',
    sha256: meta.sha256 || '',
    size_bytes: file.size,
    modified_iso: new Date(file.mtimeMs).toISOString(),
    manifest_status: meta.status || '',
    canonical_rel_path: (meta.canonicalRelPath || '').replace(/\\/g, '/'),
    macos_redownload_suffix: flags.macos_redownload,
    underscore_number_suffix: flags.underscore_number,
  };
}

function writeCsv(outPath, rows) {
  const header = [
    'source_library',
    'library_root',
    'rel_path',
    'category_folder',
    'file_name',
    'stem',
    'match_snake',
    'match_collapsed',
    'display_name',
    'sha256',
    'size_bytes',
    'modified_iso',
    'manifest_status',
    'canonical_rel_path',
    'macos_redownload_suffix',
    'underscore_number_suffix',
  ];
  const lines = [header.join(',')];
  for (const row of rows) {
    lines.push(header.map((col) => escapeCsv(row[col])).join(','));
  }
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, `${lines.join('\n')}\n`);
}

function main() {
  parseArgs();
  const argv = process.argv.slice(2);
  const outIdx = argv.indexOf('--out');
  const outPath = outIdx !== -1 && argv[outIdx + 1] ? argv[outIdx + 1] : DEFAULT_OUT;
  const workingIdx = argv.indexOf('--working');
  const workingRoot =
    workingIdx !== -1 && argv[workingIdx + 1]
      ? path.resolve(argv[workingIdx + 1])
      : path.join(PROJECT_ROOT, 'patterns');

  const libraryRoot = getRoot();
  console.log(`Scanning PDFs: ${libraryRoot}`);
  const etsyFiles = walkPdfs(libraryRoot);
  const { byRel, manifestUpdatedAt } = loadManifestByRel(libraryRoot);

  let missingSha = 0;
  const rows = [];
  for (const file of etsyFiles) {
    const sourceLib =
      libraryRoot.includes('/Embroidery') || libraryRoot.endsWith('Embroidery')
        ? 'embroidery'
        : 'etsy_purchases';
    const row = buildRow(file, sourceLib, libraryRoot, byRel);
    if (!row.sha256) missingSha += 1;
    rows.push(row);
  }

  if (fs.existsSync(workingRoot)) {
    console.log(`Scanning working folder: ${workingRoot}`);
    const workingByRel = new Map();
    for (const file of walkWorkingPdfs(workingRoot)) {
      rows.push(buildRow(file, 'embroidery_working', workingRoot, workingByRel));
    }
  } else {
    console.log(`Working folder not found yet (ok): ${workingRoot}`);
  }

  rows.sort((a, b) => {
    const lib = a.source_library.localeCompare(b.source_library);
    if (lib !== 0) return lib;
    return a.rel_path.localeCompare(b.rel_path);
  });

  writeCsv(outPath, rows);

  const catalogCopy = path.join(getCatalogDir(libraryRoot), 'PATTERN-INVENTORY.csv');
  const primarySource = rows.some((r) => r.source_library === 'embroidery')
    ? 'embroidery'
    : 'etsy_purchases';
  writeCsv(catalogCopy, rows.filter((r) => r.source_library === primarySource));

  const summary = {
    generatedAt: new Date().toISOString(),
    manifestUpdatedAt,
    libraryRoot,
    workingRoot,
    etsyPdfCount: etsyFiles.length,
    totalRows: rows.length,
    missingSha256: missingSha,
    outputs: { primary: outPath, catalogCopy },
  };
  const summaryPath = path.join(PROJECT_ROOT, 'data', 'pattern-inventory.meta.json');
  fs.writeFileSync(summaryPath, `${JSON.stringify(summary, null, 2)}\n`);

  console.log(`Etsy library PDFs: ${etsyFiles.length}`);
  console.log(`Rows written: ${rows.length}`);
  if (missingSha) {
    console.log(`Note: ${missingSha} PDF(s) not in manifest — run pattern-library scan if you need sha256.`);
  }
  console.log(`Wrote ${outPath}`);
  console.log(`Wrote ${catalogCopy}`);
  console.log(`Wrote ${summaryPath}`);
}

main();
