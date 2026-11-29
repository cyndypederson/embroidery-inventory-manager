#!/usr/bin/env node
const fs = require('fs');
const path = require('path');
const { getRoot, getCatalogDir, getAmbiguousCsvPath } = require('./lib/paths');
const { walkAllPdfs } = require('./lib/embroidery-walk');

function main() {
  const root = getRoot();
  const catalog = getCatalogDir(root);
  const skipTop = new Set(['_catalog']);
  const all = walkAllPdfs(root, { skipTop });
  const dup = all.filter((f) => f.relPath.startsWith('duplicate/'));
  const needsReview = all.filter((f) => f.relPath.startsWith('_NeedsReview/'));
  const ambiguousPath = getAmbiguousCsvPath(root);
  let ambiguousCount = 0;
  if (fs.existsSync(ambiguousPath)) {
    ambiguousCount = fs.readFileSync(ambiguousPath, 'utf8').trim().split('\n').length - 1;
  }

  const byTop = new Map();
  for (const f of all) {
    const top = f.relPath.split('/')[0];
    byTop.set(top, (byTop.get(top) || 0) + 1);
  }

  const lines = [
    '# Embroidery library sort summary',
    '',
    `Generated: ${new Date().toISOString()}`,
    `Root: ${root}`,
    '',
    `Total PDFs: **${all.length}**`,
    `In duplicate/: **${dup.length}**`,
    `In _NeedsReview/: **${needsReview.length}**`,
    `Ambiguous (pending decision): **${ambiguousCount}**`,
    '',
    '## PDFs per top folder',
    '',
  ];
  for (const [top, n] of [...byTop.entries()].sort((a, b) => b[1] - a[1])) {
    lines.push(`- ${top}: ${n}`);
  }
  lines.push('', 'See `_catalog/AMBIGUOUS.csv` for placements needing A/B/leave decisions.');
  lines.push('');

  const out = path.join(catalog, 'SORT-SUMMARY.md');
  fs.mkdirSync(catalog, { recursive: true });
  fs.writeFileSync(out, lines.join('\n'));
  console.log(`Wrote ${out}`);
  console.log(lines.slice(0, 12).join('\n'));
}

main();
