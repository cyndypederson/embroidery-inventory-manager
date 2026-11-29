#!/usr/bin/env node
/**
 * Byte-dedupe Whole shop/Wholeshop + Downloads; optional merge Wholeshop → Downloads/0-thankyou.
 */
const fs = require('fs');
const path = require('path');
const { parseArgs } = require('./lib/cli');
const { getRoot, getCatalogDir } = require('./lib/paths');
const { sha256File } = require('./lib/hash');
const { pickWholeShopKeeper } = require('./lib/canonical');
const { walkWholeShopPatternFiles } = require('./lib/wholeshop-walk');
const { moveFile } = require('./lib/fs-move');
const { ensureCatalog } = require('./lib/actions');
const { loadManifest, saveManifest, upsertFile } = require('./lib/manifest');
const { WHOLE_SHOP_FOLDER } = require('./lib/wholeshop');

async function main() {
  const argv = process.argv.slice(2);
  const mergeWholeshop = argv.includes('--merge-wholeshop');
  const { dryRun } = parseArgs();
  const root = getRoot();
  console.log(`${dryRun ? '[dry-run] ' : ''}Whole shop consolidate: ${root}`);
  ensureCatalog(root);

  const files = walkWholeShopPatternFiles(root);
  const bySize = new Map();
  for (const f of files) {
    if (!bySize.has(f.size)) bySize.set(f.size, []);
    bySize.get(f.size).push(f);
  }

  const byHash = new Map();
  for (const group of bySize.values()) {
    if (group.length < 2) {
      for (const f of group) {
        const sha256 = await sha256File(f.fullPath);
        if (!byHash.has(sha256)) byHash.set(sha256, []);
        byHash.get(sha256).push({ ...f, sha256 });
      }
      continue;
    }
    for (const f of group) {
      const sha256 = await sha256File(f.fullPath);
      if (!byHash.has(sha256)) byHash.set(sha256, []);
      byHash.get(sha256).push({ ...f, sha256 });
    }
  }

  const manifest = loadManifest(root);
  let moveCount = 0;
  let setCount = 0;

  for (const [sha256, group] of byHash) {
    if (group.length < 2) {
      upsertFile(manifest, sha256, {
        ...group[0],
        status: 'canonical',
        canonicalRelPath: group[0].relPath,
      });
      continue;
    }
    setCount += 1;
    const keeper = pickWholeShopKeeper(group);
    upsertFile(manifest, sha256, {
      ...keeper,
      status: 'canonical',
      canonicalRelPath: keeper.relPath,
    });

    for (const file of group) {
      if (file.fullPath === keeper.fullPath) continue;
      const dupDir = path.join(root, '_Duplicates', sha256.slice(0, 8));
      const dest = path.join(dupDir, file.basename);
      moveFile(root, file.fullPath, dest, { dryRun, sha256, action: 'wholeshop-dedupe' });
      moveCount += 1;
      upsertFile(manifest, sha256, {
        relPath: file.relPath,
        status: 'duplicate',
        movedTo: path.relative(root, dest),
        canonicalRelPath: keeper.relPath,
      });
    }
  }

  saveManifest(root, manifest);
  console.log(`Duplicate sets: ${setCount}; moved extras: ${moveCount}`);

  if (mergeWholeshop) {
    const srcDir = path.join(root, WHOLE_SHOP_FOLDER, 'Wholeshop');
    const destBase = path.join(root, WHOLE_SHOP_FOLDER, 'Downloads', '0-thankyou');
    if (!fs.existsSync(srcDir)) {
      console.log('No Wholeshop/ folder to merge.');
      return;
    }
    fs.mkdirSync(destBase, { recursive: true });
    let merged = 0;

    function mergeWalk(current, relUnderWholeshop) {
      const entries = fs.readdirSync(current, { withFileTypes: true });
      for (const e of entries) {
        const from = path.join(current, e.name);
        const relDest = relUnderWholeshop ? path.join(relUnderWholeshop, e.name) : e.name;
        const to = path.join(destBase, relDest);
        if (e.isDirectory()) {
          mergeWalk(from, relDest);
        } else if (e.isFile()) {
          if (fs.existsSync(to) && !dryRun) continue;
          moveFile(root, from, to, { dryRun, action: 'wholeshop-merge' });
          merged += 1;
        }
      }
    }

    mergeWalk(srcDir, '');
    console.log(`Wholeshop → Downloads/0-thankyou: ${merged} files ${dryRun ? '(dry-run)' : 'moved'}`);
    if (!dryRun && merged > 0) {
      try {
        const left = fs.readdirSync(srcDir);
        if (left.length === 0) fs.rmdirSync(srcDir);
      } catch {
        /* non-empty tree remains */
      }
    }
  }

  if (dryRun) console.log('Dry-run only. Re-run with --apply [--merge-wholeshop].');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
