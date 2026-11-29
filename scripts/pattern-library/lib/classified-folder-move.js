const path = require('path');
const { targetRelPathForPdf, EMBROIDERY_CATEGORY_FOLDERS } = require('./embroidery-layout');
const { detectAmbiguity } = require('./category-ambiguity');
const {
  normalizeTargetRelPath,
  resolveEmbroideryAnimalSubfolderDir,
} = require('./embroidery-animal-subfolder');
const { isChristmasOrXmas } = require('./christmas-match');
const { isFloralOrPlant } = require('./floral-match');
const { isJewelryPattern } = require('./jewelry-patterns');
const { classifyAnimalSubfolder } = require('./animal-subfolders');
const { canonTopFolder, titleHintTopFolder, VALID_TOPS } = require('./canonical-top-folder');
const { isMushroomPattern } = require('./mushroom-match');
const { gnomeTargetTopFolder } = require('./gnome-match');

function resolveTargetRel(root, basename, meta) {
  const stem = path.basename(basename, path.extname(basename));
  let targetRel = normalizeTargetRelPath(targetRelPathForPdf(basename, meta));
  const canonStr = String(meta.canonicalRelPath || '');
  if (
    targetRel.startsWith('_Duplicates/') ||
    targetRel.startsWith('duplicate/') ||
    targetRel.startsWith('_NeedsReview/')
  ) {
    targetRel = path.join('Unsorted', basename).replace(/\\/g, '/');
  }
  let topCanon = canonTopFolder(canonStr);
  if (
    !topCanon &&
    /guide|beginner|inspiration|step.?by.?step|instruction|color.?palette|embroidery.?guide|print.?file/i.test(
      `${canonStr} ${basename}`
    )
  ) {
    topCanon = 'Books';
  }
  if (!topCanon) {
    topCanon =
      titleHintTopFolder(stem.replace(/_/g, ' ')) ||
      titleHintTopFolder(stem) ||
      titleHintTopFolder(canonStr);
  }

  if (isMushroomPattern({
    basename,
    canonicalRelPath: meta.canonicalRelPath,
    displayName: meta.displayName,
  })) {
    topCanon = 'Fall & Halloween';
    targetRel = path.join('Fall & Halloween', basename).replace(/\\/g, '/');
  }

  const gnomeTop = gnomeTargetTopFolder({
    basename,
    canonicalRelPath: meta.canonicalRelPath,
    displayName: meta.displayName,
  });
  if (gnomeTop) {
    topCanon = gnomeTop;
    targetRel = path.join(gnomeTop, basename).replace(/\\/g, '/');
  }

  if (topCanon) {
    if (topCanon === 'Animals') {
      const sub =
        targetRel.startsWith('Animals/') && targetRel.split('/').length >= 3
          ? targetRel.split('/')[1]
          : classifyAnimalSubfolder(stem);
      const animalsRoot = path.join(root, 'Animals');
      const subName = resolveEmbroideryAnimalSubfolderDir(animalsRoot, sub);
      targetRel = path.join('Animals', subName, basename).replace(/\\/g, '/');
    } else if (topCanon === 'Books' && /satin stitch embroidery/i.test(meta.canonicalRelPath || '')) {
      targetRel = path.join('Books', 'Satin Stitch Embroidery', basename).replace(/\\/g, '/');
    } else if (!targetRel.startsWith(`${topCanon}/`)) {
      targetRel = path.join(topCanon, basename).replace(/\\/g, '/');
    }
  }

  if (targetRel.startsWith('Animals/')) {
    const parts = targetRel.split('/');
    if (parts.length >= 3) {
      parts[1] = resolveEmbroideryAnimalSubfolderDir(path.join(root, 'Animals'), parts[1]);
      targetRel = parts.join('/');
    }
  }

  return { targetRel, topCanon };
}

function isConfidentMove({ basename, meta, targetRel, topCanon }) {
  const stem = path.basename(basename, path.extname(basename));
  const amb = detectAmbiguity(stem);
  const targetTop = targetRel.split('/')[0];

  if (!targetTop || targetTop === 'duplicate' || targetTop === 'Misc' || targetTop === 'Holiday') {
    return { ok: false, reason: 'bad_target' };
  }
  if (!VALID_TOPS.has(targetTop) && !EMBROIDERY_CATEGORY_FOLDERS.includes(targetTop)) {
    return { ok: false, reason: 'invalid_top' };
  }
  if (targetTop === 'Unsorted') return { ok: false, reason: 'unsorted' };

  if (isMushroomPattern({
    basename,
    canonicalRelPath: meta.canonicalRelPath,
    displayName: meta.displayName,
  })) {
    return { ok: true, reason: 'mushroom' };
  }
  if (
    gnomeTargetTopFolder({
      basename,
      canonicalRelPath: meta.canonicalRelPath,
      displayName: meta.displayName,
    })
  ) {
    return { ok: true, reason: 'gnome' };
  }
  if (topCanon) return { ok: true, reason: 'canonical_top' };
  if (isJewelryPattern({ basename, canonicalRelPath: meta.canonicalRelPath })) {
    return { ok: true, reason: 'jewelry' };
  }
  if (isChristmasOrXmas({ basename, canonicalRelPath: meta.canonicalRelPath })) {
    return { ok: true, reason: 'christmas' };
  }
  if (isFloralOrPlant({ basename, canonicalRelPath: meta.canonicalRelPath })) {
    return { ok: true, reason: 'floral' };
  }
  if (amb) return { ok: false, reason: 'ambiguous' };
  if (EMBROIDERY_CATEGORY_FOLDERS.includes(targetTop)) {
    return { ok: true, reason: 'classifier' };
  }
  return { ok: false, reason: 'unsure' };
}

module.exports = { resolveTargetRel, isConfidentMove };
