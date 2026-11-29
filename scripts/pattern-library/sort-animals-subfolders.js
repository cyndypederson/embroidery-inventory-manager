#!/usr/bin/env node
/**
 * Move PDFs from Animals/ into Animals/<subfolder>/ based on filename keywords.
 */
const fs = require('fs');
const path = require('path');
const { parseArgs } = require('./lib/cli');
const { getRoot } = require('./lib/paths');
const { classifyAnimalSubfolder } = require('./lib/animal-subfolders');
const { resolveEmbroideryAnimalSubfolderDir } = require('./lib/embroidery-animal-subfolder');
const { sha256File } = require('./lib/hash');
const { loadManifest, saveManifest, upsertFile } = require('./lib/manifest');
const { moveFile } = require('./lib/fs-move');
const { ensureCatalog } = require('./lib/actions');

async function main() {
  const { dryRun } = parseArgs();
  const root = getRoot();
  const animalsRoot = path.join(root, 'Animals');
  console.log(`${dryRun ? '[dry-run] ' : ''}Sort Animals subfolders: ${animalsRoot}`);
  ensureCatalog(root);

  if (!fs.existsSync(animalsRoot)) {
    console.error('Animals folder not found');
    process.exit(1);
  }

  const entries = fs.readdirSync(animalsRoot, { withFileTypes: true });
  const pdfs = entries
    .filter((e) => e.isFile() && e.name.toLowerCase().endsWith('.pdf'))
    .map((e) => ({
      basename: e.name,
      fullPath: path.join(animalsRoot, e.name),
      relPath: path.join('Animals', e.name),
    }));

  const manifest = loadManifest(root);
  const counts = {};
  let moved = 0;

  for (const file of pdfs) {
    const stem = path.basename(file.basename, '.pdf');
    const sub = resolveEmbroideryAnimalSubfolderDir(animalsRoot, classifyAnimalSubfolder(stem));
    counts[sub] = (counts[sub] || 0) + 1;
    const destDir = path.join(animalsRoot, sub);
    const dest = path.join(destDir, file.basename);
    if (path.dirname(dest) === path.dirname(file.fullPath)) continue;

    const sha256 = await sha256File(file.fullPath);
    if (!dryRun) fs.mkdirSync(destDir, { recursive: true });
    const finalPath = moveFile(root, file.fullPath, dest, {
      dryRun,
      sha256,
      action: 'sort-animals-subfolder',
    });
    const rel = path.relative(root, finalPath);
    upsertFile(manifest, sha256, {
      relPath: rel,
      category: 'Animals',
      animalSubfolder: sub,
      status: 'sorted',
    });
    moved += 1;
  }

  if (!dryRun) saveManifest(root, manifest);

  console.log(`Moved ${moved} PDFs into subfolders:`);
  for (const [folder, n] of Object.entries(counts).sort((a, b) => b[1] - a[1])) {
    console.log(`  ${folder}: ${n}`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
