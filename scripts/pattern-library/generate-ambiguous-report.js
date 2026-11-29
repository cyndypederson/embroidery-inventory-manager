#!/usr/bin/env node
/**
 * Scan library PDFs and write _catalog/AMBIGUOUS.csv for human review.
 */
const fs = require('fs');
const path = require('path');
const { parseArgs } = require('./lib/cli');
const { getRoot, getAmbiguousCsvPath } = require('./lib/paths');
const { EMBROIDERY_CATEGORY_FOLDERS } = require('./lib/embroidery-layout');
const { walkAllPdfs } = require('./lib/embroidery-walk');
const { detectAmbiguity } = require('./lib/category-ambiguity');
const { ensureCatalog, escapeCsv } = require('./lib/actions');

function main() {
  parseArgs();
  const root = getRoot();
  ensureCatalog(root);

  const skipTop = new Set(['_catalog', 'duplicate', '_NeedsReview']);
  const files = walkAllPdfs(root, { skipTop });
  const rows = [];
  const seen = new Set();

  for (const file of files) {
    const stem = path.basename(file.basename, path.extname(file.basename));
    const amb = detectAmbiguity(stem);
    if (!amb) continue;
    const currentTop = file.relPath.split('/')[0];
    if (!EMBROIDERY_CATEGORY_FOLDERS.includes(currentTop) && currentTop !== 'Animals') {
      continue;
    }
    const key = `${file.relPath}|${amb.candidateA}|${amb.candidateB}`;
    if (seen.has(key)) continue;
    seen.add(key);
    rows.push({
      rel_path: file.relPath,
      file_name: file.basename,
      stem,
      candidate_a: amb.candidateA,
      candidate_b: amb.candidateB,
      reason: amb.reason,
      decision: '',
    });
  }

  rows.sort((a, b) => a.rel_path.localeCompare(b.rel_path));
  const header = ['rel_path', 'file_name', 'stem', 'candidate_a', 'candidate_b', 'reason', 'decision'];
  const lines = [header.join(',')];
  for (const row of rows) {
    lines.push(header.map((col) => escapeCsv(row[col])).join(','));
  }

  const outPath = getAmbiguousCsvPath(root);
  fs.writeFileSync(outPath, `${lines.join('\n')}\n`);
  const mdPath = path.join(path.dirname(outPath), 'AMBIGUOUS-SUMMARY.md');
  const md = [
    '# Ambiguous pattern placements',
    '',
    `Generated: ${new Date().toISOString()}`,
    '',
    `Total ambiguous files: **${rows.length}**`,
    '',
    'Fill `decision` in AMBIGUOUS-DECISIONS.csv with `A`, `B`, or `leave`.',
    '',
  ];
  fs.writeFileSync(mdPath, md.join('\n'));

  console.log(`Wrote ${rows.length} ambiguous rows → ${outPath}`);
  console.log(`Wrote ${mdPath}`);
}

main();
