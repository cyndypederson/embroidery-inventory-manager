#!/usr/bin/env node
/**
 * Move all PDFs from duplicate/<subfolders>/ into duplicate/ (flat).
 */
const fs = require('fs');
const path = require('path');
const { parseArgs } = require('./lib/cli');
const { getRoot } = require('./lib/paths');
const { moveFile } = require('./lib/fs-move');
const { ensureCatalog } = require('./lib/actions');
const { loadManifest, saveManifest } = require('./lib/manifest');
const { sha256File } = require('./lib/hash');

function removeEmptyDirs(dir) {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) removeEmptyDirs(path.join(dir, entry.name));
  }
  if (dir === path.dirname(dir)) return;
  try {
    if (fs.readdirSync(dir).length === 0) fs.rmdirSync(dir);
  } catch {
    /* ignore */
  }
}

async function main() {
  const argv = process.argv.slice(2);
  const { dryRun } = parseArgs();
  const folderIdx = argv.indexOf('--folder');
  const dupFolderName =
    folderIdx !== -1 && argv[folderIdx + 1] ? argv[folderIdx + 1] : 'duplicate';
  const root = getRoot();
  const dupRoot = path.join(root, dupFolderName);
  console.log(`${dryRun ? '[dry-run] ' : ''}Flatten ${dupFolderName}/ → single folder: ${dupRoot}`);
  if (!fs.existsSync(dupRoot)) {
    console.log('No duplicate folder.');
    return;
  }

  ensureCatalog(root);
  const manifest = loadManifest(root);
  let moved = 0;

  function walk(dir) {
    const out = [];
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.name.startsWith('.')) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) out.push(...walk(full));
      else if (entry.isFile() && entry.name.toLowerCase().endsWith('.pdf')) out.push(full);
    }
    return out;
  }

  const pdfs = walk(dupRoot);
  for (const fullPath of pdfs) {
    const rel = path.relative(root, fullPath).replace(/\\/g, '/');
    if (rel === `${dupFolderName}/${path.basename(fullPath)}`) continue;
    const dest = path.join(dupRoot, path.basename(fullPath));
    const sha256 = await sha256File(fullPath);
    const finalPath = moveFile(root, fullPath, dest, {
      dryRun,
      sha256,
      action: 'flatten-duplicate',
    });
    moved += 1;
    const newRel = path.relative(root, finalPath).replace(/\\/g, '/');
    if (manifest.relByPath) {
      delete manifest.relByPath[rel];
      manifest.relByPath[newRel] = sha256;
    }
    if (manifest.files[sha256]) {
      manifest.files[sha256].relPath = newRel;
    }
  }

  if (!dryRun) {
    removeEmptyDirs(dupRoot);
    saveManifest(root, manifest);
  }

  console.log(`Flattened: ${moved} PDF(s) into ${dupFolderName}/`);
  if (dryRun) console.log('No files moved. Re-run with --apply to execute.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
