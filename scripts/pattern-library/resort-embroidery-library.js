#!/usr/bin/env node
/**
 * Resort PDFs already in category folders when target path differs (Embroidery library).
 */
const fs = require('fs');
const path = require('path');
const { parseArgs } = require('./lib/cli');
const { getRoot, getAmbiguousDecisionsPath } = require('./lib/paths');
const { EMBROIDERY_CATEGORY_FOLDERS, targetRelPathForPdf, classifyHolidaySeasonFolder } = require('./lib/embroidery-layout');
const { walkAllPdfs } = require('./lib/embroidery-walk');
const { sha256File } = require('./lib/hash');
const { loadManifest, saveManifest, upsertFile } = require('./lib/manifest');
const { mergeEtsyCanonicalInto } = require('./lib/manifest-merge-etsy');
const { moveFile } = require('./lib/fs-move');
const { ensureCatalog, escapeCsv } = require('./lib/actions');
const { detectAmbiguity } = require('./lib/category-ambiguity');
const {
  normalizeTargetRelPath,
  resolveEmbroideryAnimalSubfolderDir,
} = require('./lib/embroidery-animal-subfolder');
const { isHolidayPattern, holidayReason } = require('./lib/holiday-match');
const { isLinkOnlyBasename } = require('./lib/paths');

const SKIP_TOP = new Set(['_catalog', 'duplicate', '_NeedsReview', 'Whole shop']);

function loadDecisions(root) {
  const decisionsPath = getAmbiguousDecisionsPath(root);
  const ambiguousPath = path.join(path.dirname(decisionsPath), 'AMBIGUOUS.csv');
  const map = new Map();
  const source = fs.existsSync(decisionsPath)
    ? decisionsPath
    : fs.existsSync(ambiguousPath)
      ? ambiguousPath
      : null;
  if (!source) return map;

  const lines = fs.readFileSync(source, 'utf8').trim().split('\n');
  if (lines.length < 2) return map;
  const header = lines[0].split(',');
  const relIdx = header.indexOf('rel_path');
  const decIdx = header.indexOf('decision');
  const aIdx = header.indexOf('candidate_a');
  const bIdx = header.indexOf('candidate_b');
  for (let i = 1; i < lines.length; i += 1) {
    const cols = parseCsvLine(lines[i]);
    const rel = cols[relIdx];
    const decision = (cols[decIdx] || '').trim().toLowerCase();
    if (!rel || !decision) continue;
    map.set(rel.replace(/\\/g, '/'), {
      decision,
      candidateA: cols[aIdx],
      candidateB: cols[bIdx],
    });
  }
  return map;
}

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

function normalizeRel(rel) {
  return String(rel || '').replace(/\\/g, '/');
}

function relDir(rel) {
  const d = path.dirname(rel);
  return d === '.' ? '' : d;
}

function applyDecisionToTarget(basename, decisionRow, defaultTargetRel) {
  if (!decisionRow) return defaultTargetRel;
  const { decision, candidateA, candidateB } = decisionRow;
  if (decision === 'leave') {
    if (!defaultTargetRel) return null;
    return normalizeRel(path.join(path.dirname(defaultTargetRel), basename));
  }
  const d = decision.toLowerCase();
  const folder = d === 'a' ? candidateA : d === 'b' ? candidateB : null;
  if (!folder) return defaultTargetRel;
  return normalizeRel(path.join(folder, basename));
}

function filterByCategory(files, categoryFilter) {
  if (!categoryFilter) return files;
  return files.filter((f) => f.relPath.split('/')[0] === categoryFilter);
}

async function main() {
  const argv = process.argv.slice(2);
  const { dryRun } = parseArgs();
  const catIdx = argv.indexOf('--category');
  const categoryFilter = catIdx !== -1 && argv[catIdx + 1] ? argv[catIdx + 1] : null;

  const root = getRoot();
  console.log(`${dryRun ? '[dry-run] ' : ''}Resort Embroidery library: ${root}`);
  if (categoryFilter) console.log(`  category filter: ${categoryFilter}`);
  ensureCatalog(root);

  const manifest = loadManifest(root);
  const { merged } = mergeEtsyCanonicalInto(manifest);
  if (merged) console.log(`Merged ${merged} canonicalRelPath entries from etsy purchases manifest`);

  const decisions = loadDecisions(root);
  let files = walkAllPdfs(root, { skipTop: SKIP_TOP });
  files = filterByCategory(files, categoryFilter);

  let moved = 0;
  let skippedAmbiguous = 0;
  let skippedSame = 0;
  let skippedLink = 0;

  for (const file of files) {
    if (isLinkOnlyBasename(file.basename)) {
      skippedLink += 1;
      continue;
    }

    const stem = path.basename(file.basename, path.extname(file.basename));
    const amb = detectAmbiguity(stem);
    const decisionRow = decisions.get(file.relPath);

    if (amb && !decisionRow) {
      skippedAmbiguous += 1;
      continue;
    }
    if (decisionRow?.decision === 'leave') {
      skippedSame += 1;
      continue;
    }

    const sha256 = await sha256File(file.fullPath);
    const meta = manifest.files[sha256] || {};
    let targetRel = normalizeTargetRelPath(targetRelPathForPdf(file.basename, meta));

    if (file.relPath.startsWith('Animals/') && isHolidayPattern(stem, meta.canonicalRelPath || '')) {
      const season = classifyHolidaySeasonFolder(stem);
      targetRel = normalizeRel(path.join(season, file.basename));
    }

    targetRel = applyDecisionToTarget(file.basename, decisionRow, targetRel);
    if (!targetRel || typeof targetRel !== 'string') continue;

    if (targetRel.startsWith('Animals/')) {
      const parts = targetRel.split('/');
      if (parts.length >= 3) {
        const animalsRoot = path.join(root, 'Animals');
        parts[1] = resolveEmbroideryAnimalSubfolderDir(animalsRoot, parts[1]);
        targetRel = parts.join('/');
      }
    }

    const currentNorm = normalizeRel(file.relPath);
    if (currentNorm === targetRel) {
      skippedSame += 1;
      continue;
    }

    const targetTop = targetRel.split('/')[0];
    if (!targetTop) continue;
    if (targetTop === 'Unsorted' || targetTop === 'Misc' || targetTop === 'Holiday') continue;
    if (!EMBROIDERY_CATEGORY_FOLDERS.includes(targetTop) && targetTop !== 'Animals') {
      continue;
    }

    const dest = path.join(root, targetRel);
    const finalPath = moveFile(root, file.fullPath, dest, {
      dryRun,
      sha256,
      action: 'resort-embroidery',
    });
    moved += 1;
    upsertFile(manifest, sha256, {
      relPath: normalizeRel(path.relative(root, finalPath)),
      category: targetTop,
      status: 'sorted',
      holidayMatch: holidayReason(stem, meta.canonicalRelPath || ''),
    });
  }

  if (!dryRun) saveManifest(root, manifest);
  console.log(
    `Moved: ${moved}; same/leave: ${skippedSame}; ambiguous (no decision): ${skippedAmbiguous}; link PDFs: ${skippedLink}`
  );
  if (dryRun) console.log('No files moved. Re-run with --apply to execute.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
