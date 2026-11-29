#!/usr/bin/env node
/**
 * Propose or apply category moves using lib/pattern-routing.js
 * Default: dry-run → _catalog/proposed-category-moves.csv
 */
const fs = require('fs');
const path = require('path');
const { getRoot, getCatalogDir, isLinkOnlyBasename } = require('./lib/paths');
const { walkAllPdfs } = require('./lib/embroidery-walk');
const { proposeTargetRelPath, topFolderFromRel } = require('./lib/pattern-routing');
const { mergeInventorySubpath } = require('./lib/june-layout');
const { EMBROIDERY_LIBRARY_ROOT } = require('./lib/paths');
const { moveFile } = require('./lib/fs-move');
const { loadManifest, saveManifest, upsertFile } = require('./lib/manifest');
const { escapeCsv, ensureCatalog } = require('./lib/actions');

const SKIP_TOP = new Set(['_catalog', 'duplicate', '_Duplicates', '_NeedsReview', 'Whole shop']);

function parseArgs(argv) {
  const apply = argv.includes('--apply');
  const dryRun = !apply;
  let only = null;
  const onlyIdx = argv.indexOf('--only');
  if (onlyIdx !== -1 && argv[onlyIdx + 1]) {
    only = argv[onlyIdx + 1];
  }
  const rootIdx = argv.indexOf('--root');
  if (rootIdx !== -1 && argv[rootIdx + 1]) {
    process.env.PATTERN_LIBRARY_ROOT = argv[rootIdx + 1];
  }
  const includeLow = argv.includes('--include-low');
  const fromOnly = argv.includes('--from-only');
  const hybridSubpaths = argv.includes('--hybrid-inventory-subpaths');
  return { apply, dryRun, only, includeLow, fromOnly, hybridSubpaths };
}

function loadBaselineInventory() {
  const path = require('path');
  const fs = require('fs');
  const PROJECT_ROOT = path.resolve(__dirname, '../..');
  const candidates = [
    path.join(EMBROIDERY_LIBRARY_ROOT, '_catalog/PATTERN-INVENTORY.csv'),
    path.join(PROJECT_ROOT, 'data/pattern-inventory.csv'),
  ];
  const csvPath = candidates.find((p) => fs.existsSync(p));
  if (!csvPath) return { map: new Map(), path: null };
  const lines = fs.readFileSync(csvPath, 'utf8').trim().split('\n');
  const header = lines[0].split(',');
  const shaIdx = header.indexOf('sha256');
  const relIdx = header.indexOf('rel_path');
  const map = new Map();
  if (shaIdx === -1 || relIdx === -1) return { map, path: csvPath };
  for (let i = 1; i < lines.length; i += 1) {
    const cols = lines[i].split(',');
    const sha = cols[shaIdx];
    const rel = cols[relIdx];
    if (sha && rel) map.set(sha, rel.replace(/\\/g, '/'));
  }
  return { map, path: csvPath };
}

function relToShaFromManifest(manifest) {
  const map = new Map();
  for (const [sha, rec] of Object.entries(manifest.files || {})) {
    const rel = String(rec.relPath || '').replace(/\\/g, '/');
    if (rel) map.set(rel, sha);
  }
  return map;
}

function manifestByRel(manifest) {
  const map = new Map();
  const files = manifest.files || manifest;
  if (files && typeof files === 'object' && !Array.isArray(files)) {
    for (const meta of Object.values(files)) {
      if (meta && meta.relPath) {
        map.set(meta.relPath.replace(/\\/g, '/'), meta);
      }
    }
  }
  return map;
}

function matchesOnlyFilter(currentRel, targetRel, only) {
  if (!only) return true;
  const curTop = topFolderFromRel(currentRel);
  const tgtTop = topFolderFromRel(targetRel);
  const o = only.toLowerCase();
  if (curTop.toLowerCase() === o || tgtTop.toLowerCase() === o) return true;
  if (only === 'Books' && targetRel.startsWith('Books/')) return true;
  return false;
}

function main() {
  const { apply, dryRun, only, includeLow, fromOnly, hybridSubpaths } = parseArgs(
    process.argv.slice(2)
  );
  const root = getRoot();
  ensureCatalog(root);

  let manifest = loadManifest(root);
  const byRel = manifestByRel(manifest);
  const relToSha = relToShaFromManifest(manifest);
  const baseline = hybridSubpaths ? loadBaselineInventory() : { map: new Map(), path: null };
  if (hybridSubpaths && baseline.path) {
    console.log(`Hybrid subpaths: ${baseline.path} (${baseline.map.size} sha paths)`);
  }

  const pdfs = walkAllPdfs(root, { skipTop: SKIP_TOP });
  const moves = [];

  for (const file of pdfs) {
    const rel = file.relPath.replace(/\\/g, '/');
    if (isLinkOnlyBasename(file.basename)) continue;

    const meta = byRel.get(rel) || {};
    const sha = relToSha.get(rel);
    const baselineRel = sha ? baseline.map.get(sha) : null;
    const proposal = proposeTargetRelPath(
      {
        basename: file.basename,
        relPath: rel,
        displayName: meta.displayName,
        pdfTitle: meta.pdfTitle,
        root,
      },
      { root, baselineRel: hybridSubpaths ? baselineRel : null }
    );

    if (proposal.confidence === 'low' && !includeLow) continue;

    let targetRel = proposal.targetRel.replace(/\\/g, '/');
    if (hybridSubpaths && baselineRel) {
      targetRel = mergeInventorySubpath(targetRel, baselineRel);
    }
    if (targetRel === rel) continue;
    if (!matchesOnlyFilter(rel, targetRel, only)) continue;
    if (fromOnly && only && topFolderFromRel(rel).toLowerCase() !== only.toLowerCase()) continue;

    moves.push({
      from: rel,
      to: targetRel,
      reason: proposal.reason,
      confidence: proposal.confidence,
      fullFrom: file.fullPath,
    });
  }

  moves.sort((a, b) => a.from.localeCompare(b.from));

  const csvPath = path.join(getCatalogDir(root), 'proposed-category-moves.csv');
  const lines = ['from,to,reason,confidence'];
  for (const m of moves) {
    lines.push(
      [escapeCsv(m.from), escapeCsv(m.to), escapeCsv(m.reason), escapeCsv(m.confidence)].join(',')
    );
  }
  fs.writeFileSync(csvPath, `${lines.join('\n')}\n`, 'utf8');

  console.log(`Library: ${root}`);
  console.log(`Proposed moves: ${moves.length}${only ? ` (filter --only ${only})` : ''}`);
  console.log(`Wrote ${csvPath}`);

  if (apply) {
    let applied = 0;
    for (const m of moves) {
      if (!fs.existsSync(m.fullFrom)) {
        console.warn(`Skip missing: ${m.from}`);
        continue;
      }
      const destFull = path.join(root, m.to.replace(/\//g, path.sep));
      const sha = require('crypto')
        .createHash('sha256')
        .update(fs.readFileSync(m.fullFrom))
        .digest('hex');
      const finalTo = moveFile(root, m.fullFrom, destFull, { dryRun: false, sha256: sha });
      const finalRel = path.relative(root, finalTo).replace(/\\/g, '/');
      upsertFile(manifest, sha, {
        relPath: finalRel,
        fullPath: finalTo,
        basename: path.basename(finalRel),
        size: fs.statSync(finalTo).size,
        mtimeMs: fs.statSync(finalTo).mtimeMs,
        sha256: sha,
        status: 'sorted',
      });
      applied += 1;
    }
    saveManifest(root, manifest);
    console.log(`Applied ${applied} moves.`);
  } else {
    console.log('Dry-run only. Re-run with --apply to move files.');
  }
}

main();
