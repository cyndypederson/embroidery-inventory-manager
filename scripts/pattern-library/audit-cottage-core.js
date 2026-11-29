#!/usr/bin/env node
/**
 * List Cottage Core PDFs that routing would move elsewhere (dry audit from inventory CSV or live walk).
 */
const fs = require('fs');
const path = require('path');
const { getRoot, getCatalogDir } = require('./lib/paths');
const { walkAllPdfs } = require('./lib/embroidery-walk');
const { proposeTargetRelPath, topFolderFromRel } = require('./lib/pattern-routing');
const { escapeCsv, ensureCatalog } = require('./lib/actions');

const PROJECT_ROOT = path.resolve(__dirname, '../..');
const DEFAULT_INVENTORY = path.join(PROJECT_ROOT, 'data', 'pattern-inventory.csv');

function fromInventory(csvPath) {
  const re = /Embroidery,([^,]+\.pdf),Cottage Core,([^,]+\.pdf),/;
  const rows = [];
  for (const line of fs.readFileSync(csvPath, 'utf8').split('\n')) {
    const m = line.match(re);
    if (m) rows.push({ rel: m[1], basename: m[2] });
  }
  return rows;
}

function fromDrive(root) {
  return walkAllPdfs(root, { skipTop: new Set(['_catalog', 'duplicate', '_Duplicates']) })
    .filter((f) => f.relPath.replace(/\\/g, '/').startsWith('Cottage Core/'))
    .map((f) => ({ rel: f.relPath.replace(/\\/g, '/'), basename: f.basename }));
}

function main() {
  const useDrive = process.argv.includes('--live');
  const root = useDrive ? getRoot() : null;
  const files = useDrive ? fromDrive(root) : fromInventory(DEFAULT_INVENTORY);
  const moves = [];
  let staying = 0;

  for (const { rel, basename } of files) {
    const proposal = proposeTargetRelPath({ basename, relPath: rel, root: root || undefined });
    const curTop = topFolderFromRel(rel);
    const tgtTop = topFolderFromRel(proposal.targetRel);
    if (tgtTop === curTop && proposal.targetRel.replace(/\\/g, '/') === rel.replace(/\\/g, '/')) {
      staying += 1;
      continue;
    }
    moves.push({
      from: rel,
      to: proposal.targetRel,
      reason: proposal.reason,
      confidence: proposal.confidence,
    });
  }

  moves.sort((a, b) => a.from.localeCompare(b.from));
  const outDir = root ? getCatalogDir(root) : path.join(PROJECT_ROOT, 'data');
  ensureCatalog(root || path.join(PROJECT_ROOT, 'data'));
  const csvPath = path.join(outDir, 'cottage-core-audit-moves.csv');
  const lines = ['from,to,reason,confidence'];
  for (const m of moves) {
    lines.push(
      [escapeCsv(m.from), escapeCsv(m.to), escapeCsv(m.reason), escapeCsv(m.confidence)].join(',')
    );
  }
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(csvPath, `${lines.join('\n')}\n`, 'utf8');

  const byDest = {};
  for (const m of moves) {
    const top = topFolderFromRel(m.to);
    byDest[top] = (byDest[top] || 0) + 1;
  }

  console.log(`Cottage Core audit (${useDrive ? 'live Drive' : 'inventory CSV'})`);
  console.log(`  Files in folder: ${files.length}`);
  console.log(`  Staying put: ${staying}`);
  console.log(`  Would move out: ${moves.length}`);
  console.log(`  By destination: ${JSON.stringify(byDest)}`);
  console.log(`Wrote ${csvPath}`);
  if (moves.length) {
    console.log('\nSample moves:');
    for (const m of moves.slice(0, 25)) {
      console.log(`  ${m.from} → ${m.to} (${m.reason})`);
    }
    if (moves.length > 25) console.log(`  … and ${moves.length - 25} more in CSV`);
  }
}

main();
