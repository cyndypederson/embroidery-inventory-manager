#!/usr/bin/env node
/**
 * Read-only inventory: Whole shop link PDFs, Wholeshop/, Downloads/<slug>/.
 */
const fs = require('fs');
const path = require('path');
const { parseArgs } = require('./lib/cli');
const { getRoot, getCatalogDir } = require('./lib/paths');
const { WHOLE_SHOP_FOLDER } = require('./lib/wholeshop');
const { listWholeShopRootLinkPdfs } = require('./lib/wholeshop-walk');

function loadLinks(root) {
  const p = path.join(getCatalogDir(root), 'wholeshop-links.json');
  if (!fs.existsSync(p)) {
    throw new Error(`Missing ${p} — run extract-wholeshop-links.js first`);
  }
  return JSON.parse(fs.readFileSync(p, 'utf8'));
}

function countTree(dir) {
  const counts = { pdf: 0, png: 0, jpg: 0, zip: 0, other: 0, totalBytes: 0 };
  let maxDepth = 0;
  const notable = new Set();

  function walk(current, depth) {
    if (depth > maxDepth) maxDepth = depth;
    let entries;
    try {
      entries = fs.readdirSync(current, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      if (e.name === '.DS_Store' || e.name.startsWith('._')) continue;
      const full = path.join(current, e.name);
      if (e.isDirectory()) {
        const relFromDir = path.relative(dir, full);
        if (/^extracted$/i.test(e.name) || /^from-chrome$/i.test(e.name)) {
          notable.add(relFromDir);
        }
        walk(full, depth + 1);
      } else if (e.isFile()) {
        const ext = path.extname(e.name).toLowerCase();
        let stat;
        try {
          stat = fs.statSync(full);
        } catch {
          continue;
        }
        counts.totalBytes += stat.size;
        if (ext === '.pdf') counts.pdf += 1;
        else if (ext === '.png') counts.png += 1;
        else if (ext === '.jpg' || ext === '.jpeg') counts.jpg += 1;
        else if (ext === '.zip') counts.zip += 1;
        else counts.other += 1;
      }
    }
  }

  if (fs.existsSync(dir)) walk(dir, 0);
  return { counts, maxDepth, notable: [...notable].sort() };
}

function duplicateBasenames(dir) {
  const byName = new Map();
  function walk(current) {
    let entries;
    try {
      entries = fs.readdirSync(current, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      const full = path.join(current, e.name);
      if (e.isDirectory()) walk(full);
      else if (e.isFile() && /\.pdf$/i.test(e.name)) {
        const key = e.name.toLowerCase();
        byName.set(key, (byName.get(key) || 0) + 1);
      }
    }
  }
  if (fs.existsSync(dir)) walk(dir);
  return [...byName.entries()].filter(([, n]) => n > 1).length;
}

function formatBytes(n) {
  if (n >= 1024 ** 3) return `${(n / 1024 ** 3).toFixed(2)} GB`;
  if (n >= 1024 ** 2) return `${(n / 1024 ** 2).toFixed(1)} MB`;
  return `${Math.round(n / 1024)} KB`;
}

function main() {
  parseArgs();
  const root = getRoot();
  const links = loadLinks(root);
  const catalog = getCatalogDir(root);
  fs.mkdirSync(catalog, { recursive: true });

  const rootPdfs = listWholeShopRootLinkPdfs(root);
  const slugRows = [];
  const bySlug = new Map();

  for (const shop of links.shops) {
    if (!bySlug.has(shop.shopSlug)) {
      bySlug.set(shop.shopSlug, {
        shopSlug: shop.shopSlug,
        sourcePdfs: [],
        downloadDir: shop.downloadDir,
        urlTypes: new Set(),
      });
    }
    const row = bySlug.get(shop.shopSlug);
    row.sourcePdfs.push(shop.sourcePdf);
    for (const u of shop.urls || []) {
      if (u.type) row.urlTypes.add(u.type);
    }
  }

  for (const row of bySlug.values()) {
    const absDir = path.join(root, row.downloadDir);
    const { counts, maxDepth, notable } = countTree(absDir);
    const dupNames = duplicateBasenames(absDir);
    slugRows.push({
      ...row,
      urlTypes: [...row.urlTypes].sort().join(';'),
      sourcePdfs: row.sourcePdfs.join('; '),
      pdf: counts.pdf,
      png: counts.png,
      jpg: counts.jpg,
      zip: counts.zip,
      other: counts.other,
      totalFiles: counts.pdf + counts.png + counts.jpg + counts.zip + counts.other,
      totalBytes: counts.totalBytes,
      maxDepth,
      notable: notable.join('; '),
      duplicateBasenames: dupNames,
      empty: counts.pdf + counts.png + counts.jpg + counts.zip + counts.other === 0,
    });
  }

  slugRows.sort((a, b) => a.shopSlug.localeCompare(b.shopSlug));

  const wholeshopDir = path.join(root, WHOLE_SHOP_FOLDER, 'Wholeshop');
  const wholeshopStats = countTree(wholeshopDir);
  let wholeshopTop = [];
  if (fs.existsSync(wholeshopDir)) {
    wholeshopTop = fs
      .readdirSync(wholeshopDir, { withFileTypes: true })
      .filter((e) => e.isDirectory() || (e.isFile() && /\.pdf$/i.test(e.name)))
      .map((e) => e.name)
      .slice(0, 40);
  }

  const stitcher = links.shops.find((s) => s.shopSlug === '0-thankyou');

  const md = [];
  md.push('# Whole shop inventory');
  md.push('');
  md.push(`Generated: ${new Date().toISOString()}`);
  md.push(`Root: \`${root}\``);
  md.push('');
  md.push('## Root link PDFs');
  md.push('');
  md.push(`| File | Size | Classified as link |`);
  md.push(`|------|------|-------------------|`);
  for (const p of rootPdfs.sort((a, b) => a.basename.localeCompare(b.basename))) {
    md.push(`| ${p.basename} | ${formatBytes(p.size)} | ${p.isLink ? 'yes' : 'no'} |`);
  }
  md.push('');
  md.push(`Total: **${rootPdfs.length}** PDFs at \`${WHOLE_SHOP_FOLDER}/\` root.`);
  md.push('');
  md.push('## Wholeshop/ (Stitcher bundle — not in links JSON as a folder)');
  md.push('');
  md.push(
    `- PDFs: **${wholeshopStats.counts.pdf}**, PNG: ${wholeshopStats.counts.png}, JPG: ${wholeshopStats.counts.jpg}`
  );
  md.push(`- Total size: **${formatBytes(wholeshopStats.counts.totalBytes)}**`);
  md.push(`- Max folder depth: ${wholeshopStats.maxDepth}`);
  md.push(
    `- **Proposed mapping:** merge into \`Downloads/0-thankyou/\` (source: \`${stitcher?.sourcePdf || '0-thankyou-link.pdf'}\`, Drive folder link in wholeshop-links.json).`
  );
  md.push(`- Top-level entries (sample): ${wholeshopTop.slice(0, 15).join(', ')}${wholeshopTop.length > 15 ? '…' : ''}`);
  md.push('');
  md.push('## Downloads/ per shopSlug');
  md.push('');
  md.push(
    '| shopSlug | source PDF(s) | PDFs | all files | size | max depth | dup basenames | empty | notable |'
  );
  md.push(
    '|----------|---------------|------|-----------|------|-----------|---------------|-------|---------|'
  );
  for (const r of slugRows) {
    md.push(
      `| ${r.shopSlug} | ${r.sourcePdfs.replace(/\|/g, '/')} | ${r.pdf} | ${r.totalFiles} | ${formatBytes(r.totalBytes)} | ${r.maxDepth} | ${r.duplicateBasenames} | ${r.empty ? 'yes' : ''} | ${r.notable || ''} |`
    );
  }
  md.push('');
  md.push('## Gaps / flags');
  md.push('');
  const emptySlugs = slugRows.filter((r) => r.empty).map((r) => r.shopSlug);
  md.push(`- Empty download dirs: **${emptySlugs.join(', ') || '(none)'}**`);
  const dupSlugs = slugRows.filter((r) => r.duplicateBasenames > 0);
  md.push(
    `- Shops with duplicate PDF basenames (verify with byte hash): ${dupSlugs.map((r) => `${r.shopSlug} (${r.duplicateBasenames})`).join(', ') || '(none)'}`
  );
  const multiSource = slugRows.filter((r) => r.sourcePdfs.includes(';'));
  md.push(
    `- Multi link-PDF → same slug: ${multiSource.map((r) => r.shopSlug).join(', ') || '(none)'}`
  );

  const csvHeader =
    'shopSlug,sourcePdfs,downloadDir,pdf,png,jpg,zip,other,totalFiles,totalBytes,maxDepth,duplicateBasenames,empty,notable,urlTypes';
  const csvLines = [csvHeader];
  for (const r of slugRows) {
    csvLines.push(
      [
        r.shopSlug,
        `"${r.sourcePdfs.replace(/"/g, '""')}"`,
        r.downloadDir,
        r.pdf,
        r.png,
        r.jpg,
        r.zip,
        r.other,
        r.totalFiles,
        r.totalBytes,
        r.maxDepth,
        r.duplicateBasenames,
        r.empty,
        `"${r.notable.replace(/"/g, '""')}"`,
        `"${r.urlTypes.replace(/"/g, '""')}"`,
      ].join(',')
    );
  }

  const mdPath = path.join(catalog, 'WHOLESHOP-INVENTORY.md');
  const csvPath = path.join(catalog, 'WHOLESHOP-INVENTORY.csv');
  fs.writeFileSync(mdPath, md.join('\n') + '\n');
  fs.writeFileSync(csvPath, csvLines.join('\n') + '\n');
  console.log(`Wrote ${mdPath}`);
  console.log(`Wrote ${csvPath}`);
}

main();
