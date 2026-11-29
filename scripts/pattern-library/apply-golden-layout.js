#!/usr/bin/env node
/**
 * Restore Embroidery library to the Oct 2026 inventory "golden" paths (no deletes).
 * Files not in the inventory are routed with the same classifier used for resort passes.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { parseArgs } = require('./lib/cli');
const { getRoot, getCatalogDir, EMBROIDERY_LIBRARY_ROOT } = require('./lib/paths');
const { walkAllPdfs } = require('./lib/embroidery-walk');
const { appendAction, ensureCatalog, escapeCsv } = require('./lib/actions');
const { ensureDirForFile, uniqueDest } = require('./lib/fs-move');
const { loadManifest, saveManifest, upsertFile } = require('./lib/manifest');
const { resolveTargetRel, isConfidentMove } = require('./lib/classified-folder-move');

const PROJECT_ROOT = path.resolve(__dirname, '../..');
const DEFAULT_BASELINE = path.join(PROJECT_ROOT, 'data', 'pattern-inventory.csv');
const STAGING_DIR = '_catalog/golden-layout-staging';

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

function buildRelToSha(manifest) {
  const relToSha = new Map();
  for (const [sha, rec] of Object.entries(manifest.files || {})) {
    const rel = String(rec.relPath || '').replace(/\\/g, '/');
    if (rel) relToSha.set(rel, sha);
  }
  return relToSha;
}

function metaForSha(manifest, sha) {
  return manifest.files[sha] || {};
}

function routeOrphan(root, basename, meta) {
  const { targetRel, topCanon } = resolveTargetRel(root, basename, meta);
  const confidence = isConfidentMove({ basename, meta, targetRel, topCanon });
  if (confidence.ok) {
    return { toRel: targetRel.replace(/\\/g, '/'), reason: `routed:${confidence.reason}` };
  }
  return {
    toRel: path.join('Unsorted', basename).replace(/\\/g, '/'),
    reason: `routed:unsure_${confidence.reason}`,
  };
}

function parseBaselineArg(argv) {
  const idx = argv.indexOf('--baseline');
  if (idx !== -1 && argv[idx + 1]) return path.resolve(argv[idx + 1]);
  const driveCopy = path.join(EMBROIDERY_LIBRARY_ROOT, '_catalog/PATTERN-INVENTORY.csv');
  if (fs.existsSync(driveCopy)) return driveCopy;
  return DEFAULT_BASELINE;
}

function main() {
  const { dryRun } = parseArgs();
  const baselinePath = parseBaselineArg(process.argv.slice(2));
  const root = getRoot();
  ensureCatalog(root);

  const baseline = loadBaseline(baselinePath);
  const manifest = loadManifest(root);
  const relToSha = buildRelToSha(manifest);
  const pdfs = walkAllPdfs(root, { skipTop: SKIP_TOP });

  const plan = [];
  let alreadyOk = 0;

  for (const file of pdfs) {
    const rel = file.relPath.replace(/\\/g, '/');
    let sha = relToSha.get(rel);
    if (!sha) {
      sha = sha256FileSync(file.fullPath);
      relToSha.set(rel, sha);
    }

    const meta = metaForSha(manifest, sha);
    let toRel = baseline.get(sha);
    let source = 'baseline';

    if (!toRel) {
      const routed = routeOrphan(root, file.basename, meta);
      toRel = routed.toRel;
      source = routed.reason;
    } else if (toRel !== rel) {
      const goldenFull = path.join(root, toRel.replace(/\//g, path.sep));
      if (fs.existsSync(goldenFull) && goldenFull !== file.fullPath) {
        try {
          const keeperSha = relToSha.get(toRel.replace(/\\/g, '/')) || sha256FileSync(goldenFull);
          if (keeperSha === sha) {
            toRel = path.join('duplicate', rel).replace(/\\/g, '/');
            source = 'duplicate-extra';
          }
        } catch {
          /* keep baseline target */
        }
      }
    }

    if (toRel === rel) {
      alreadyOk += 1;
      continue;
    }

    plan.push({
      sha256: sha,
      fromRel: rel,
      toRel,
      basename: file.basename,
      source,
      fullFrom: file.fullPath,
    });
  }

  const planPath = path.join(getCatalogDir(root), 'golden-layout-plan.csv');
  const lines = ['sha256,from_rel,to_rel,basename,source'];
  for (const r of plan) {
    lines.push(
      [r.sha256, r.fromRel, r.toRel, r.basename, r.source].map(escapeCsv).join(',')
    );
  }
  fs.writeFileSync(planPath, `${lines.join('\n')}\n`, 'utf8');

  console.log(`Library: ${root}`);
  console.log(`Golden baseline: ${baselinePath} (${baseline.size} paths)`);
  console.log(`PDFs scanned: ${pdfs.length}`);
  console.log(`Already at golden path: ${alreadyOk}`);
  console.log(`To move: ${plan.length}`);
  console.log(`Plan: ${planPath}`);

  if (plan.length === 0) {
    console.log('Nothing to move.');
    return;
  }

  if (dryRun) {
    console.log('Dry-run only. Re-run with --apply to move files (no deletes).');
    return;
  }

  const stagingRoot = path.join(root, STAGING_DIR);
  fs.mkdirSync(stagingRoot, { recursive: true });

  for (const r of plan) {
    r.stagedPath = pickStagingPath(stagingRoot, r.sha256);
    appendAction(root, {
      action: 'golden-layout-stage',
      from: r.fullFrom,
      to: r.stagedPath,
      sha256: r.sha256,
    });
    ensureDirForFile(r.stagedPath);
    fs.renameSync(r.fullFrom, r.stagedPath);
  }

  let placed = 0;
  for (const r of plan) {
    const staged = r.stagedPath;
    if (!staged || !fs.existsSync(staged)) {
      console.warn(`Skip missing staged: ${r.sha256} (${r.fromRel})`);
      continue;
    }
    const dest = path.join(root, r.toRel.replace(/\//g, path.sep));
    const finalDest = uniqueDest(dest);
    appendAction(root, {
      action: 'golden-layout',
      from: staged,
      to: finalDest,
      sha256: r.sha256,
    });
    ensureDirForFile(finalDest);
    fs.renameSync(staged, finalDest);
    const finalRel = path.relative(root, finalDest).replace(/\\/g, '/');
    upsertFile(manifest, r.sha256, {
      relPath: finalRel,
      finalPath: finalRel,
      status: 'golden-layout',
    });
    placed += 1;
  }

  saveManifest(root, manifest);

  try {
    const left = fs.readdirSync(stagingRoot).filter((n) => n.toLowerCase().endsWith('.pdf'));
    if (left.length === 0) fs.rmdirSync(stagingRoot);
  } catch {
    /* keep staging if not empty */
  }

  console.log(`Golden layout: moved ${placed} PDFs (no files deleted).`);
}

function pickStagingPath(stagingRoot, sha) {
  let staged = path.join(stagingRoot, `${sha}.pdf`);
  if (!fs.existsSync(staged)) return staged;
  let n = 1;
  while (fs.existsSync(path.join(stagingRoot, `${sha}_${n}.pdf`))) n += 1;
  return path.join(stagingRoot, `${sha}_${n}.pdf`);
}

try {
  main();
} catch (err) {
  console.error(err);
  process.exit(1);
}
