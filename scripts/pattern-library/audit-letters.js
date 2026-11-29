#!/usr/bin/env node
/**
 * List PDFs outside Letters/ that routing or letter-patterns would move to Letters/.
 */
const fs = require('fs');
const path = require('path');
const { getRoot, getCatalogDir } = require('./lib/paths');
const { walkAllPdfs } = require('./lib/embroidery-walk');
const { proposeTargetRelPath, topFolderFromRel } = require('./lib/pattern-routing');
const { isLetterPatternBasename } = require('./lib/letter-patterns');
const { escapeCsv, ensureCatalog } = require('./lib/actions');

function main() {
  const root = getRoot();
  ensureCatalog(root);
  const files = walkAllPdfs(root, { skipTop: new Set(['_catalog', 'duplicate', '_Duplicates']) });
  const moves = [];
  let inLetters = 0;

  for (const f of files) {
    const rel = f.relPath.replace(/\\/g, '/');
    const top = topFolderFromRel(rel);
    if (top === 'Letters') {
      inLetters += 1;
      continue;
    }
    const proposal = proposeTargetRelPath({ basename: f.basename, relPath: rel, root });
    const tgtTop = topFolderFromRel(proposal.targetRel);
    const byName = isLetterPatternBasename(f.basename);
    if (tgtTop !== 'Letters' && !byName) continue;
    if (proposal.targetRel.replace(/\\/g, '/') === rel) continue;
    moves.push({
      from: rel,
      to: proposal.targetRel,
      reason: proposal.reason,
      confidence: proposal.confidence,
    });
  }

  moves.sort((a, b) => a.from.localeCompare(b.from));
  const outDir = getCatalogDir(root);
  const csvPath = path.join(outDir, 'letters-audit-moves.csv');
  const lines = ['from,to,reason,confidence'];
  for (const m of moves) {
    lines.push(
      [escapeCsv(m.from), escapeCsv(m.to), escapeCsv(m.reason), escapeCsv(m.confidence)].join(',')
    );
  }
  fs.writeFileSync(csvPath, `${lines.join('\n')}\n`, 'utf8');

  const byFrom = {};
  for (const m of moves) {
    const t = topFolderFromRel(m.from);
    byFrom[t] = (byFrom[t] || 0) + 1;
  }

  console.log('Letters folder audit (live Drive)');
  console.log(`  Already in Letters/: ${inLetters}`);
  console.log(`  Would move → Letters/: ${moves.length}`);
  console.log(`  By source folder: ${JSON.stringify(byFrom)}`);
  console.log(`Wrote ${csvPath}`);
  if (moves.length) {
    console.log('\nSample moves:');
    for (const m of moves.slice(0, 15)) {
      console.log(`  ${m.from} → ${m.to} (${m.reason})`);
    }
  }
}

main();
