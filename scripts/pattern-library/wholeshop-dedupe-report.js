#!/usr/bin/env node
/**
 * Read-only byte-duplicate report for Whole shop/Wholeshop + Downloads.
 */
const fs = require('fs');
const path = require('path');
const { parseArgs } = require('./lib/cli');
const { getRoot, getCatalogDir } = require('./lib/paths');
const { sha256File } = require('./lib/hash');
const { pickWholeShopKeeper } = require('./lib/canonical');
const { walkWholeShopPatternFiles, shopSlugFromRelPath } = require('./lib/wholeshop-walk');

const KEEPER_RULES = `
Keeper rules (pickWholeShopKeeper):
1. Prefer Whole shop/Downloads/<slug>/ over Whole shop/Wholeshop/
2. Prefer shallower path (fewer folders)
3. Deprioritize filenames with " (1)" / " (2)" suffixes
4. Link/access PDFs at Whole shop root are excluded from this scan
`.trim();

function logProgress(logPath, msg) {
  fs.appendFileSync(logPath, `${new Date().toISOString()} ${msg}\n`);
}

function folderPair(a, b) {
  const sa = shopSlugFromRelPath(a) || 'other';
  const sb = shopSlugFromRelPath(b) || 'other';
  return [sa, sb].sort().join(' vs ');
}

async function main() {
  parseArgs();
  const root = getRoot();
  const catalog = getCatalogDir(root);
  fs.mkdirSync(catalog, { recursive: true });
  const logPath = path.join(catalog, 'wholeshop-dedupe-report.log');
  fs.writeFileSync(logPath, `Started ${new Date().toISOString()}\n`);

  const files = walkWholeShopPatternFiles(root);
  logProgress(logPath, `Pattern files to index: ${files.length}`);

  const bySize = new Map();
  for (const f of files) {
    if (!bySize.has(f.size)) bySize.set(f.size, []);
    bySize.get(f.size).push(f);
  }

  const candidates = [...bySize.values()].filter((g) => g.length > 1);
  logProgress(logPath, `Size collision groups: ${candidates.length}`);

  const byHash = new Map();
  let hashed = 0;
  for (const group of candidates) {
    for (const f of group) {
      const sha256 = await sha256File(f.fullPath);
      if (!byHash.has(sha256)) byHash.set(sha256, []);
      byHash.get(sha256).push({ ...f, sha256 });
      hashed += 1;
      if (hashed % 100 === 0) {
        logProgress(logPath, `Hashed ${hashed} collision candidates`);
        console.log(`  hashed ${hashed} collision candidates...`);
      }
    }
  }

  const dupSets = [...byHash.entries()].filter(([, g]) => g.length > 1);
  let extraCount = 0;
  let wastedBytes = 0;
  const pairCounts = new Map();

  const csvRows = [
    'sha256_prefix,size_bytes,keeper_relPath,extra_relPath,keeper_slug,extra_slug',
  ];

  for (const [sha256, group] of dupSets) {
    const keeper = pickWholeShopKeeper(group);
    const size = keeper.size;
    for (const f of group) {
      if (f.fullPath === keeper.fullPath) continue;
      extraCount += 1;
      wastedBytes += size;
      const pair = folderPair(keeper.relPath, f.relPath);
      pairCounts.set(pair, (pairCounts.get(pair) || 0) + 1);
      csvRows.push(
        [
          sha256.slice(0, 12),
          size,
          `"${keeper.relPath.replace(/"/g, '""')}"`,
          `"${f.relPath.replace(/"/g, '""')}"`,
          shopSlugFromRelPath(keeper.relPath),
          shopSlugFromRelPath(f.relPath),
        ].join(',')
      );
    }
  }

  const summary = [];
  summary.push('# Whole shop duplicate report (summary)');
  summary.push('');
  summary.push(`Generated: ${new Date().toISOString()}`);
  summary.push('');
  summary.push(KEEPER_RULES);
  summary.push('');
  summary.push(`Pattern files scanned: **${files.length}**`);
  summary.push(`Duplicate sets (byte-identical): **${dupSets.length}**`);
  summary.push(`Extra copies to remove: **${extraCount}**`);
  summary.push(`Approx space reclaimable: **${(wastedBytes / 1024 ** 3).toFixed(2)} GB**`);
  summary.push('');
  summary.push('## Breakdown by folder pair (keeper slug vs extra slug)');
  summary.push('');
  summary.push('| Pair | Extra copies |');
  summary.push('|------|--------------|');
  for (const [pair, n] of [...pairCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 30)) {
    summary.push(`| ${pair} | ${n} |`);
  }

  const csvPath = path.join(catalog, 'WHOLESHOP-DUPES.csv');
  const summaryPath = path.join(catalog, 'WHOLESHOP-DUPES-SUMMARY.md');
  fs.writeFileSync(csvPath, csvRows.join('\n') + '\n');
  fs.writeFileSync(summaryPath, summary.join('\n') + '\n');
  logProgress(logPath, `Done. sets=${dupSets.length} extras=${extraCount}`);

  console.log(`Duplicate sets: ${dupSets.length}; extra copies: ${extraCount}`);
  console.log(`Wrote ${summaryPath}`);
  console.log(`Wrote ${csvPath}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
