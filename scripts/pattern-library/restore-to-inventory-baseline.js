#!/usr/bin/env node
/**
 * Restore PDF layout to a scanned inventory snapshot (default: data/pattern-inventory.csv
 * from the Oct 2026 export — paths before bulk automated resort passes).
 *
 * Uses _catalog/restore-staging/ to avoid overwrite cycles when swapping paths.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { parseArgs } = require('./lib/cli');
const { getRoot, getCatalogDir } = require('./lib/paths');
const { walkAllPdfs } = require('./lib/embroidery-walk');
const { appendAction, ensureCatalog, escapeCsv } = require('./lib/actions');
const { ensureDirForFile, uniqueDest } = require('./lib/fs-move');

const PROJECT_ROOT = path.resolve(__dirname, '../..');
const DEFAULT_BASELINE = path.join(PROJECT_ROOT, 'data', 'pattern-inventory.csv');
const STAGING_DIR = '_catalog/restore-staging';

const SKIP_TOP = new Set([
  '_catalog',
  'duplicate',
  '_Duplicates',
  '_NeedsReview',
  'Whole shop',
]);

function parseCsvLine(line) {
  const out = [];
  let cur = '';
  let inQ = false;
  for (let i = 0; i < line.length; i += 1) {
    const c = line[i];
    if (inQ) {
      if (c === '"' && line[i + 1] === '"') {
        cur += '"';
        i += 1;
      } else if (c === '"') inQ = false;
      else cur += c;
    } else if (c === '"') inQ = true;
    else if (c === ',') {
      out.push(cur);
      cur = '';
    } else cur += c;
  }
  out.push(cur);
  return out;
}

function loadBaseline(csvPath) {
  if (!fs.existsSync(csvPath)) {
    throw new Error(`Baseline inventory not found: ${csvPath}`);
  }
  const lines = fs.readFileSync(csvPath, 'utf8').trim().split('\n');
  const header = parseCsvLine(lines[0]);
  const shaIdx = header.indexOf('sha256');
  const relIdx = header.indexOf('rel_path');
  if (shaIdx === -1 || relIdx === -1) {
    throw new Error('Baseline CSV must include sha256 and rel_path columns');
  }
  const map = new Map();
  for (let i = 1; i < lines.length; i += 1) {
    const cols = parseCsvLine(lines[i]);
    const sha = cols[shaIdx];
    const rel = cols[relIdx];
    if (sha && rel) map.set(sha, rel.replace(/\\/g, '/'));
  }
  return map;
}

function sha256FileSync(filePath) {
  return crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
}

function parseBaselineArg(argv) {
  const idx = argv.indexOf('--baseline');
  if (idx !== -1 && argv[idx + 1]) return path.resolve(argv[idx + 1]);
  return DEFAULT_BASELINE;
}

function main() {
  const { dryRun } = parseArgs();
  const baselinePath = parseBaselineArg(process.argv.slice(2));
  const root = getRoot();
  ensureCatalog(root);

  const baseline = loadBaseline(baselinePath);
  const pdfs = walkAllPdfs(root, { skipTop: SKIP_TOP });

  const reloc = [];
  let alreadyOk = 0;
  let unknown = 0;

  for (const file of pdfs) {
    const rel = file.relPath.replace(/\\/g, '/');
    const sha = sha256FileSync(file.fullPath);
    const targetRel = baseline.get(sha);
    if (!targetRel) {
      unknown += 1;
      continue;
    }
    if (targetRel === rel) {
      alreadyOk += 1;
      continue;
    }
    reloc.push({
      sha256: sha,
      fromRel: rel,
      toRel: targetRel,
      fullFrom: file.fullPath,
      basename: file.basename,
    });
  }

  const planPath = path.join(getCatalogDir(root), 'restore-to-baseline.csv');
  const planLines = ['sha256,from_rel,to_rel,basename'];
  for (const r of reloc) {
    planLines.push(
      [r.sha256, r.fromRel, r.toRel, r.basename].map(escapeCsv).join(',')
    );
  }
  fs.writeFileSync(planPath, `${planLines.join('\n')}\n`, 'utf8');

  console.log(`Library: ${root}`);
  console.log(`Baseline: ${baselinePath} (${baseline.size} paths)`);
  console.log(`PDFs scanned: ${pdfs.length}`);
  console.log(`Already match baseline: ${alreadyOk}`);
  console.log(`To restore: ${reloc.length}`);
  console.log(`Not in baseline (unchanged): ${unknown}`);
  console.log(`Plan: ${planPath}`);

  if (reloc.length === 0) {
    console.log('Nothing to restore.');
    return;
  }

  if (dryRun) {
    console.log('Dry-run only. Re-run with --apply to move files.');
    return;
  }

  const stagingRoot = path.join(root, STAGING_DIR);
  fs.mkdirSync(stagingRoot, { recursive: true });

  for (const r of reloc) {
    const staged = path.join(stagingRoot, `${r.sha256}.pdf`);
    appendAction(root, {
      action: 'restore-stage',
      from: path.join(root, r.fromRel),
      to: staged,
      sha256: r.sha256,
    });
    ensureDirForFile(staged);
    fs.renameSync(r.fullFrom, staged);
  }

  let placed = 0;
  for (const r of reloc) {
    const staged = path.join(stagingRoot, `${r.sha256}.pdf`);
    if (!fs.existsSync(staged)) {
      console.warn(`Skip missing staged: ${r.sha256}`);
      continue;
    }
    const dest = path.join(root, r.toRel.replace(/\//g, path.sep));
    const finalDest = uniqueDest(dest);
    appendAction(root, {
      action: 'restore-baseline',
      from: staged,
      to: finalDest,
      sha256: r.sha256,
    });
    ensureDirForFile(finalDest);
    fs.renameSync(staged, finalDest);
    placed += 1;
  }

  try {
    const left = fs.readdirSync(stagingRoot).filter((n) => n.endsWith('.pdf'));
    if (left.length === 0) fs.rmdirSync(stagingRoot);
  } catch {
    /* keep staging if not empty */
  }

  console.log(`Restored ${placed} PDFs to baseline layout.`);
}

try {
  main();
} catch (err) {
  console.error(err);
  process.exit(1);
}
