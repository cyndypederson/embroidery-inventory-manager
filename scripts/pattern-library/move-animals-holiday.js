#!/usr/bin/env node
/**
 * Move holiday-themed PDFs from Animals/** to seasonal folders (Embroidery layout).
 */
const fs = require('fs');
const path = require('path');
const { parseArgs } = require('./lib/cli');
const { getRoot } = require('./lib/paths');
const { isHolidayPattern, holidayReason } = require('./lib/holiday-match');
const { classifyHolidaySeasonFolder } = require('./lib/embroidery-layout');
const { sha256File } = require('./lib/hash');
const { loadManifest, saveManifest, upsertFile } = require('./lib/manifest');
const { moveFile } = require('./lib/fs-move');
const { ensureCatalog } = require('./lib/actions');

function loadInventoryByRel(projectRoot) {
  const csvPath = path.join(projectRoot, 'data', 'pattern-inventory.csv');
  const byRel = new Map();
  if (!fs.existsSync(csvPath)) return byRel;
  const { execFileSync } = require('child_process');
  const py = `
import csv
from pathlib import Path
p = Path(${JSON.stringify(csvPath)})
with p.open(newline='', encoding='utf-8') as f:
    for row in csv.DictReader(f):
        rel = row.get('rel_path','')
        if rel.startswith('Animals/'):
            print(rel + '\\t' + (row.get('canonical_rel_path') or ''))
`;
  try {
    const out = execFileSync('python3', ['-c', py], { encoding: 'utf8' });
    for (const line of out.split(/\n/)) {
      if (!line) continue;
      const tab = line.indexOf('\t');
      if (tab === -1) continue;
      byRel.set(line.slice(0, tab), line.slice(tab + 1));
    }
  } catch {
    /* inventory optional */
  }
  return byRel;
}

function walkAnimalPdfs(animalsRoot, relPrefix = 'Animals') {
  const out = [];
  for (const entry of fs.readdirSync(animalsRoot, { withFileTypes: true })) {
    if (entry.name.startsWith('.')) continue;
    const full = path.join(animalsRoot, entry.name);
    const rel = path.join(relPrefix, entry.name);
    if (entry.isDirectory()) {
      out.push(...walkAnimalPdfs(full, rel));
    } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.pdf')) {
      out.push({ fullPath: full, relPath: rel.replace(/\\/g, '/'), basename: entry.name });
    }
  }
  return out;
}

async function main() {
  const { dryRun } = parseArgs();
  const root = getRoot();
  const projectRoot = path.resolve(__dirname, '../..');
  const animalsRoot = path.join(root, 'Animals');
  console.log(`${dryRun ? '[dry-run] ' : ''}Move holiday patterns: Animals → seasonal folders`);
  ensureCatalog(root);

  if (!fs.existsSync(animalsRoot)) {
    console.error('Animals folder missing');
    process.exit(1);
  }

  const byRel = loadInventoryByRel(projectRoot);
  const manifest = loadManifest(root);
  const files = walkAnimalPdfs(animalsRoot);
  let moved = 0;
  let skipped = 0;
  const reasons = { title: 0, canonical_path: 0 };

  for (const file of files) {
    const stem = path.basename(file.basename, '.pdf');
    const sha256 = await sha256File(file.fullPath);
    const meta = manifest.files[sha256] || {};
    const canon =
      byRel.get(file.relPath) || meta.canonicalRelPath || meta.canonical_rel_path || '';
    if (!isHolidayPattern(stem, canon)) {
      skipped += 1;
      continue;
    }
    const reason = holidayReason(stem, canon);
    if (reason) reasons[reason] += 1;

    const season = classifyHolidaySeasonFolder(stem);
    const dest = path.join(root, season, file.basename);
    const finalPath = moveFile(root, file.fullPath, dest, {
      dryRun,
      sha256,
      action: 'move-animals-holiday',
    });
    const rel = path.relative(root, finalPath);
    upsertFile(manifest, sha256, {
      relPath: rel,
      category: season,
      status: 'sorted',
      movedFromAnimals: file.relPath,
      holidayMatch: reason,
    });
    moved += 1;
  }

  if (!dryRun) saveManifest(root, manifest);
  console.log(`Moved: ${moved}; left in Animals: ${skipped}`);
  console.log(`  matched by title: ${reasons.title}; by source folder: ${reasons.canonical_path}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
