#!/usr/bin/env node
/**
 * Reorganize the Etsy purchases library to match the Embroidery folder layout.
 * Phase 1: merge legacy category trees (Florals → Florals and Plants, etc.)
 * Phase 2: split Holiday → seasonal folders
 * Phase 3: relocate Misc (and loose root PDFs) using manifest + keyword rules
 * Phase 4: sort Animals into subfolders
 * Phase 5: move holiday-themed PDFs out of Animals into seasonal folders
 */
const fs = require('fs');
const path = require('path');
const { parseArgs } = require('./lib/cli');
const { getRoot } = require('./lib/paths');
const { moveFile } = require('./lib/fs-move');
const { ensureCatalog } = require('./lib/actions');
const { sha256File } = require('./lib/hash');
const { loadManifest, saveManifest, upsertFile } = require('./lib/manifest');
const { classifyAnimalSubfolder } = require('./lib/animal-subfolders');
const { isHolidayPattern, holidayReason } = require('./lib/holiday-match');
const {
  LEGACY_TOP_TO_EMBROIDERY,
  classifyHolidaySeasonFolder,
  targetRelPathForPdf,
  isEmbroideryCategoryTop,
} = require('./lib/embroidery-layout');

const SKIP_TOP = new Set(['_Duplicates', '_catalog', 'Whole shop']);

function removeEmptyDirs(dir) {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) removeEmptyDirs(path.join(dir, entry.name));
  }
  if (fs.readdirSync(dir).length === 0) fs.rmdirSync(dir);
}

function mergeLegacyTree(root, fromTop, toTop, dryRun, stats) {
  const fromAbs = path.join(root, fromTop);
  if (!fs.existsSync(fromAbs)) return;

  function walk(current, relInside) {
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      if (entry.name.startsWith('.')) continue;
      const rel = relInside ? path.join(relInside, entry.name) : entry.name;
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) {
        walk(full, rel);
      } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.pdf')) {
        const dest = path.join(root, toTop, rel);
        if (path.resolve(full) === path.resolve(dest)) continue;
        moveFile(root, full, dest, { dryRun, sha256: '', action: 'migrate-merge' });
        stats.merged += 1;
      }
    }
  }

  walk(fromAbs, '');
  if (!dryRun) removeEmptyDirs(fromAbs);
}

function splitHolidayFolder(root, dryRun, stats) {
  const holidayAbs = path.join(root, 'Holiday');
  if (!fs.existsSync(holidayAbs)) return;

  for (const entry of fs.readdirSync(holidayAbs, { withFileTypes: true })) {
    if (!entry.isFile() || !entry.name.toLowerCase().endsWith('.pdf')) continue;
    const stem = path.basename(entry.name, '.pdf');
    const season = classifyHolidaySeasonFolder(stem);
    const dest = path.join(root, season, entry.name);
    const full = path.join(holidayAbs, entry.name);
    moveFile(root, full, dest, { dryRun, sha256: '', action: 'migrate-holiday-split' });
    stats.holidaySplit += 1;
  }
  if (!dryRun) removeEmptyDirs(holidayAbs);
}

function walkPdfsUnder(rootDir, relPrefix = '') {
  const out = [];
  if (!fs.existsSync(rootDir)) return out;
  for (const entry of fs.readdirSync(rootDir, { withFileTypes: true })) {
    if (entry.name.startsWith('.')) continue;
    const rel = relPrefix ? path.join(relPrefix, entry.name) : entry.name;
    const full = path.join(rootDir, entry.name);
    if (entry.isDirectory()) {
      const top = rel.split(path.sep)[0];
      if (SKIP_TOP.has(top)) continue;
      out.push(...walkPdfsUnder(full, rel));
    } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.pdf')) {
      out.push({ fullPath: full, relPath: rel.replace(/\\/g, '/'), basename: entry.name });
    }
  }
  return out;
}

async function relocateMiscAndRoot(root, dryRun, stats, manifest) {
  const miscAbs = path.join(root, 'Misc');
  const files = [];
  if (fs.existsSync(miscAbs)) {
    for (const entry of fs.readdirSync(miscAbs, { withFileTypes: true })) {
      if (entry.isFile() && entry.name.toLowerCase().endsWith('.pdf')) {
        files.push({
          fullPath: path.join(miscAbs, entry.name),
          relPath: path.join('Misc', entry.name).replace(/\\/g, '/'),
          basename: entry.name,
        });
      }
    }
  }
  for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
    if (!entry.isFile() || !entry.name.toLowerCase().endsWith('.pdf')) continue;
    files.push({
      fullPath: path.join(root, entry.name),
      relPath: entry.name,
      basename: entry.name,
    });
  }

  for (const file of files) {
    const sha256 = await sha256File(file.fullPath);
    const meta = manifest.files[sha256] || {};
    const targetRel = targetRelPathForPdf(file.basename, meta);
    const dest = path.join(root, targetRel);
    if (path.resolve(file.fullPath) === path.resolve(dest)) continue;
    const finalPath = moveFile(root, file.fullPath, dest, {
      dryRun,
      sha256,
      action: 'migrate-relocate',
    });
    const rel = path.relative(root, finalPath).replace(/\\/g, '/');
    upsertFile(manifest, sha256, {
      relPath: rel,
      category: rel.split('/')[0],
      status: 'sorted',
    });
    stats.relocated += 1;
  }
}

async function sortAnimalsSubfolders(root, dryRun, stats, manifest) {
  const animalsRoot = path.join(root, 'Animals');
  if (!fs.existsSync(animalsRoot)) return;

  function collect(dir, relPrefix) {
    const pdfs = [];
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.name.startsWith('.')) continue;
      const full = path.join(dir, entry.name);
      const rel = path.join(relPrefix, entry.name).replace(/\\/g, '/');
      if (entry.isDirectory()) pdfs.push(...collect(full, rel));
      else if (entry.isFile() && entry.name.toLowerCase().endsWith('.pdf')) {
        const parts = rel.split('/');
        if (parts.length === 2) pdfs.push({ fullPath: full, relPath: rel, basename: entry.name });
      }
    }
    return pdfs;
  }

  const loose = collect(animalsRoot, 'Animals');
  for (const file of loose) {
    const stem = path.basename(file.basename, '.pdf');
    const sub = classifyAnimalSubfolder(stem);
    const dest = path.join(animalsRoot, sub, file.basename);
    if (path.dirname(dest) === path.dirname(file.fullPath)) continue;
    const sha256 = await sha256File(file.fullPath);
    if (!dryRun) fs.mkdirSync(path.dirname(dest), { recursive: true });
    const finalPath = moveFile(root, file.fullPath, dest, {
      dryRun,
      sha256,
      action: 'migrate-animals-subfolder',
    });
    upsertFile(manifest, sha256, {
      relPath: path.relative(root, finalPath).replace(/\\/g, '/'),
      category: 'Animals',
      animalSubfolder: sub,
      status: 'sorted',
    });
    stats.animalsSorted += 1;
  }
}

async function moveHolidayFromAnimals(root, dryRun, stats, manifest) {
  const animalsRoot = path.join(root, 'Animals');
  if (!fs.existsSync(animalsRoot)) return;

  function walk(dir, relPrefix) {
    const out = [];
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.name.startsWith('.')) continue;
      const full = path.join(dir, entry.name);
      const rel = path.join(relPrefix, entry.name).replace(/\\/g, '/');
      if (entry.isDirectory()) out.push(...walk(full, rel));
      else if (entry.isFile() && entry.name.toLowerCase().endsWith('.pdf')) {
        out.push({ fullPath: full, relPath: rel, basename: entry.name });
      }
    }
    return out;
  }

  for (const file of walk(animalsRoot, 'Animals')) {
    const stem = path.basename(file.basename, '.pdf');
    const sha256 = await sha256File(file.fullPath);
    const meta = manifest.files[sha256] || {};
    const canon = meta.canonicalRelPath || '';
    if (!isHolidayPattern(stem, canon)) continue;
    const season = classifyHolidaySeasonFolder(stem);
    const dest = path.join(root, season, file.basename);
    const finalPath = moveFile(root, file.fullPath, dest, {
      dryRun,
      sha256,
      action: 'migrate-animals-holiday',
    });
    upsertFile(manifest, sha256, {
      relPath: path.relative(root, finalPath).replace(/\\/g, '/'),
      category: season,
      status: 'sorted',
      holidayMatch: holidayReason(stem, canon),
    });
    stats.animalsHoliday += 1;
  }
}

function removeLegacyEmpty(root, dryRun) {
  const legacyTops = [...Object.keys(LEGACY_TOP_TO_EMBROIDERY), 'Holiday', 'Misc'];
  for (const name of legacyTops) {
    const abs = path.join(root, name);
    if (!fs.existsSync(abs)) continue;
    const remaining = fs.readdirSync(abs).filter((n) => !n.startsWith('.'));
    if (remaining.length === 0 && !dryRun) fs.rmdirSync(abs);
  }
}

async function main() {
  const { dryRun } = parseArgs();
  const root = getRoot();
  console.log(`${dryRun ? '[dry-run] ' : ''}Migrate library → Embroidery layout: ${root}`);
  ensureCatalog(root);

  const stats = {
    merged: 0,
    holidaySplit: 0,
    relocated: 0,
    animalsSorted: 0,
    animalsHoliday: 0,
  };
  const manifest = loadManifest(root);

  for (const [from, to] of Object.entries(LEGACY_TOP_TO_EMBROIDERY)) {
    console.log(`Merge ${from} → ${to}`);
    mergeLegacyTree(root, from, to, dryRun, stats);
  }

  console.log('Split Holiday → seasonal folders');
  splitHolidayFolder(root, dryRun, stats);

  console.log('Relocate Misc + root PDFs');
  await relocateMiscAndRoot(root, dryRun, stats, manifest);

  console.log('Sort Animals subfolders');
  await sortAnimalsSubfolders(root, dryRun, stats, manifest);

  console.log('Move holiday patterns out of Animals');
  await moveHolidayFromAnimals(root, dryRun, stats, manifest);

  removeLegacyEmpty(root, dryRun);

  if (!dryRun) saveManifest(root, manifest);

  console.log('\nDone:', stats);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
