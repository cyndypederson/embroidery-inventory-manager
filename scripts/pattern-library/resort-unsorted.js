#!/usr/bin/env node
/**
 * Move PDFs out of Unsorted/ using manifest canonicalRelPath + keyword rules.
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
const {
  EMBROIDERY_CATEGORY_FOLDERS,
  classifyHolidaySeasonFolder,
  classifyCategoryEmbroidery,
} = require('./lib/embroidery-layout');

const WHOLESHOP_CATEGORY_MAP = {
  ALPHABET: 'Letters',
  ANIMALS: 'Animals',
  'ANIMALS EMBROIDERY': 'Animals',
  AUTUMN: 'Fall & Halloween',
  'AUTUMN HALLOWEEN': 'Fall & Halloween',
  'AUTUMN HALLOWEEN EMBROIDERY': 'Fall & Halloween',
  CELESTIAL: 'Celestial',
  CHRISTMAS: 'Winter & Christmas',
  'CHRISTMAS EMBROIDERY': 'Winter & Christmas',
  'CHRISTIAN EMBROIDERY': 'Winter & Christmas',
  CLOTHING: 'Cottage Core',
  'CLOTHING EMBROIDERY': 'Cottage Core',
  'KIDS DESIGNS': 'Baby & Kids',
  'KIDS EMBROIDERY': 'Baby & Kids',
  FLORALS: 'Florals and Plants',
  'FLORAL EMBROIDERY': 'Florals and Plants',
  FOOD: 'Food',
  'FOOD EMBROIDERY': 'Food',
  GOTHIC: 'Fantasy & Gothic',
  'GOTHIC EMBROIDERY': 'Fantasy & Gothic',
  HOLIDAYS: 'Winter & Christmas',
  JEWELRY: 'Jewelry',
  'JEWELRY EMBROIDERY': 'Jewelry',
  LOVE: 'Love',
  'LOVE EMBROIDERY': 'Love',
  'QUOTE&WORDS': 'Snarky',
  'QUOTE & WORDS': 'Snarky',
  SNARKY: 'Snarky',
  OTHERS: null,
  MISC: null,
};

function normalizeKey(seg) {
  return String(seg || '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, ' ');
}

function targetFromCanonical(basename, canonicalRelPath) {
  const c = String(canonicalRelPath || '').replace(/\\/g, '/');
  const stem = path.basename(basename, path.extname(basename));

  const embMarker = 'from-embroidery-folder/';
  const embIdx = c.indexOf(embMarker);
  if (embIdx !== -1) {
    const rest = c.slice(embIdx + embMarker.length);
    const dir = path.dirname(rest);
    const top = dir.split('/')[0];
    if (top === 'Animals') {
      return path.join('Animals', classifyAnimalSubfolder(stem), basename).replace(/\\/g, '/');
    }
    if (top === 'Holiday') {
      return path.join(classifyHolidaySeasonFolder(stem), basename).replace(/\\/g, '/');
    }
    if (EMBROIDERY_CATEGORY_FOLDERS.includes(top) || top === 'Jewelry') {
      return path.join(dir, basename).replace(/\\/g, '/');
    }
  }

  const extMarker = '/extracted/';
  const extIdx = c.indexOf(extMarker);
  if (extIdx !== -1) {
    const after = c.slice(extIdx + extMarker.length);
    const parts = after.split('/');
    let categorySeg = parts[0];
    if (parts.length > 1 && !WHOLESHOP_CATEGORY_MAP[normalizeKey(categorySeg)]) {
      categorySeg = parts[0];
    }
    const key = normalizeKey(categorySeg);
    let top = WHOLESHOP_CATEGORY_MAP[key];
    if (!top && parts.length > 1) {
      top = WHOLESHOP_CATEGORY_MAP[normalizeKey(parts[1])];
    }
    if (top === 'Animals') {
      return path.join('Animals', classifyAnimalSubfolder(stem), basename).replace(/\\/g, '/');
    }
    if (top) {
      return path.join(top, basename).replace(/\\/g, '/');
    }
  }

  if (/\/_Unprocessed\/drive-download-/i.test(c)) {
    return null;
  }

  return null;
}

function targetRelPath(basename, manifestEntry) {
  const fromCanon = targetFromCanonical(basename, manifestEntry?.canonicalRelPath);
  if (fromCanon) return fromCanon;

  const stem = path.basename(basename, path.extname(basename));
  const category = classifyCategoryEmbroidery(stem);
  if (category === 'Misc') return path.join('Unsorted', basename).replace(/\\/g, '/');
  if (category === 'Animals') {
    return path.join('Animals', classifyAnimalSubfolder(stem), basename).replace(/\\/g, '/');
  }
  return path.join(category, basename).replace(/\\/g, '/');
}

async function main() {
  const { dryRun } = parseArgs();
  const root = getRoot();
  const unsortedRoot = path.join(root, 'Unsorted');
  console.log(`${dryRun ? '[dry-run] ' : ''}Resort Unsorted/: ${unsortedRoot}`);
  ensureCatalog(root);

  if (!fs.existsSync(unsortedRoot)) {
    console.log('No Unsorted folder.');
    return;
  }

  const manifest = loadManifest(root);
  const files = fs
    .readdirSync(unsortedRoot, { withFileTypes: true })
    .filter((e) => e.isFile() && e.name.toLowerCase().endsWith('.pdf'))
    .map((e) => ({
      fullPath: path.join(unsortedRoot, e.name),
      basename: e.name,
    }));

  const stats = { moved: 0, stayed: 0 };
  const destTops = {};

  for (const file of files) {
    const sha256 = await sha256File(file.fullPath);
    const meta = manifest.files[sha256] || {};
    const targetRel = targetRelPath(file.basename, meta);
    if (targetRel.startsWith('Unsorted/')) {
      stats.stayed += 1;
      continue;
    }
    const dest = path.join(root, targetRel);
    if (path.resolve(file.fullPath) === path.resolve(dest)) {
      stats.stayed += 1;
      continue;
    }
    const finalPath = moveFile(root, file.fullPath, dest, {
      dryRun,
      sha256,
      action: 'resort-unsorted',
    });
    const rel = path.relative(root, finalPath).replace(/\\/g, '/');
    const top = rel.split('/')[0];
    destTops[top] = (destTops[top] || 0) + 1;
    upsertFile(manifest, sha256, {
      relPath: rel,
      category: top,
      status: 'sorted',
    });
    stats.moved += 1;
  }

  if (!dryRun) saveManifest(root, manifest);

  console.log('Moved:', stats.moved, 'Remaining in Unsorted:', stats.stayed);
  console.log('By destination:', destTops);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
