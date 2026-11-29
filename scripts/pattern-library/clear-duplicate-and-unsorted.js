#!/usr/bin/env node
/**
 * Empty duplicate/ (remove byte-identical extras; promote orphans) and file Unsorted/ PDFs.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { parseArgs } = require('./lib/cli');
const { getRoot, getCatalogDir } = require('./lib/paths');
const { walkAllPdfs } = require('./lib/embroidery-walk');
const { proposeTargetRelPath } = require('./lib/pattern-routing');
const { moveFile } = require('./lib/fs-move');
const { loadManifest, saveManifest, upsertFile } = require('./lib/manifest');
const { appendAction, ensureCatalog } = require('./lib/actions');
const { EMBROIDERY_LIBRARY_ROOT } = require('./lib/paths');

const SKIP = new Set(['_catalog', 'duplicate', '_Duplicates', '_NeedsReview', 'Whole shop', 'Unsorted']);

function sha256File(p) {
  return crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
}

function loadBaselineMap() {
  const candidates = [
    path.join(EMBROIDERY_LIBRARY_ROOT, '_catalog/PATTERN-INVENTORY.csv'),
    path.join(__dirname, '../../data/pattern-inventory.csv'),
  ];
  const csvPath = candidates.find((p) => fs.existsSync(p));
  if (!csvPath) return new Map();
  const map = new Map();
  const lines = fs.readFileSync(csvPath, 'utf8').trim().split('\n');
  const header = lines[0].split(',');
  const si = header.indexOf('sha256');
  const ri = header.indexOf('rel_path');
  for (let i = 1; i < lines.length; i += 1) {
    const cols = lines[i].split(',');
    if (cols[si] && cols[ri]) map.set(cols[si], cols[ri].replace(/\\/g, '/'));
  }
  return map;
}

function buildShaIndex(root) {
  const index = new Map();
  for (const f of walkAllPdfs(root, { skipTop: SKIP })) {
    const sha = sha256File(f.fullPath);
    index.set(sha, f.relPath.replace(/\\/g, '/'));
  }
  return index;
}

function main() {
  const { dryRun } = parseArgs();
  const root = getRoot();
  ensureCatalog(root);
  const baseline = loadBaselineMap();
  let manifest = loadManifest(root);
  const shaIndex = buildShaIndex(root);

  const dupRoot = path.join(root, 'duplicate');
  let removed = 0;
  let promoted = 0;

  function walkUnder(subdir) {
    const out = [];
    const base = path.join(root, subdir);
    if (!fs.existsSync(base)) return out;
    function walk(cur, rel) {
      for (const name of fs.readdirSync(cur)) {
        if (name.startsWith('.') || name === '.DS_Store') continue;
        const full = path.join(cur, name);
        const r = rel ? `${rel}/${name}` : name;
        if (fs.statSync(full).isDirectory()) walk(full, r);
        else if (name.toLowerCase().endsWith('.pdf') && !name.startsWith('._')) {
          out.push({ fullPath: full, relPath: r.replace(/\\/g, '/'), basename: name });
        }
      }
    }
    walk(base, subdir.replace(/\\/g, '/'));
    return out;
  }

  if (fs.existsSync(dupRoot)) {
    for (const f of walkUnder('duplicate')) {
      const sha = sha256File(f.fullPath);
      const keeper = shaIndex.get(sha);
      if (keeper && !keeper.startsWith('duplicate/')) {
        appendAction(
          root,
          { action: 'duplicate-remove-extra', from: f.fullPath, to: '', sha256: sha },
          dryRun
        );
        if (!dryRun) {
          fs.unlinkSync(f.fullPath);
          delete manifest.files[sha];
        }
        removed += 1;
        continue;
      }
      const baseRel = baseline.get(sha);
      const proposal = proposeTargetRelPath(
        { basename: f.basename, relPath: f.relPath, root },
        { root, baselineRel: baseRel }
      );
      let targetRel = proposal.targetRel.replace(/\\/g, '/');
      if (targetRel.startsWith('duplicate/') || targetRel.startsWith('Unsorted/')) {
        targetRel = path.join('Misc', f.basename).replace(/\\/g, '/');
      }
      const dest = path.join(root, targetRel.replace(/\//g, path.sep));
      if (!dryRun) {
        const finalTo = moveFile(root, f.fullPath, dest, { dryRun: false, sha256: sha });
        const finalRel = path.relative(root, finalTo).replace(/\\/g, '/');
        upsertFile(manifest, sha, { relPath: finalRel, status: 'promoted-from-duplicate' });
        shaIndex.set(sha, finalRel);
      }
      promoted += 1;
    }
  }

  const unsortedRoot = path.join(root, 'Unsorted');
  let unsortedMoved = 0;
  if (fs.existsSync(unsortedRoot)) {
    const unsortedFiles = walkUnder('Unsorted');
    for (const f of unsortedFiles) {
      const sha = sha256File(f.fullPath);
      const baseRel = baseline.get(sha);
      const proposal = proposeTargetRelPath(
        { basename: f.basename, relPath: f.relPath, root },
        { root, baselineRel: baseRel }
      );
      let targetRel = proposal.targetRel.replace(/\\/g, '/');
      if (targetRel.startsWith('Unsorted/')) {
        targetRel = path.join('Books/Quotes', f.basename).replace(/\\/g, '/');
      }
      if (targetRel === f.relPath.replace(/\\/g, '/')) continue;
      if (!dryRun) {
        const dest = path.join(root, targetRel.replace(/\//g, path.sep));
        const finalTo = moveFile(root, f.fullPath, dest, { dryRun: false, sha256: sha });
        const finalRel = path.relative(root, finalTo).replace(/\\/g, '/');
        upsertFile(manifest, sha, { relPath: finalRel, status: 'unsorted-evict' });
      }
      unsortedMoved += 1;
    }
  }

  if (!dryRun) saveManifest(root, manifest);

  console.log(`${dryRun ? '[dry-run] ' : ''}duplicate extras removed: ${removed}`);
  console.log(`${dryRun ? '[dry-run] ' : ''}duplicate orphans promoted: ${promoted}`);
  console.log(`${dryRun ? '[dry-run] ' : ''}unsorted filed: ${unsortedMoved}`);
}

main();
