const path = require('path');
const { classifyCategory: classifyLegacy } = require('./keywords');
const { classifyAnimalSubfolder } = require('./animal-subfolders');
const { classifyHolidaySeasonFolder, normalizeHay } = require('./holiday-season');

/** Top-level folders aligned with Google Drive Embroidery library. */
const EMBROIDERY_CATEGORY_FOLDERS = [
  '4th of July',
  'Adventure & Travel',
  'Animals',
  'Baby & Kids',
  'Bohemian & Folk',
  'Books',
  'Celestial',
  'Characters',
  'Cottage Core',
  'Fall & Halloween',
  'Fantasy & Gothic',
  'Florals and Plants',
  'Food',
  'Jewelry',
  'Letters',
  'Love',
  'Music',
  'Outlines',
  'Retro',
  'Snarky',
  'Spring & Summer',
  'Unsorted',
  'Vintage',
  'Winter & Christmas',
  'Reference',
];

/** Old Etsy library top-level names → new Embroidery-aligned names (merge targets). */
const LEGACY_TOP_TO_EMBROIDERY = {
  Florals: 'Florals and Plants',
  Houseplants: 'Florals and Plants',
  'Food-Drink': 'Food',
  Gothic: 'Fantasy & Gothic',
  'Books-Tea': 'Books',
  Monograms: 'Letters',
  'People-Portraits': 'Unsorted',
};

const LEGACY_TOP_FOLDERS = [
  ...Object.keys(LEGACY_TOP_TO_EMBROIDERY),
  'Holiday',
  'Misc',
  'Celestial',
  'Animals',
  'Jewelry',
  'Snarky',
  'Reference',
];

function mapLegacyCategory(category) {
  if (!category || category === '?' || category === 'Misc') return category;
  if (LEGACY_TOP_TO_EMBROIDERY[category]) return LEGACY_TOP_TO_EMBROIDERY[category];
  if (category === 'Holiday') return 'Holiday';
  if (EMBROIDERY_CATEGORY_FOLDERS.includes(category)) return category;
  return category;
}

function translateManifestRelPath(relPath) {
  if (!relPath) return null;
  const normalized = relPath.replace(/\\/g, '/');
  const parts = normalized.split('/');
  const first = parts[0];
  if (first === 'Holiday') {
    const stem = path.basename(normalized, path.extname(normalized));
    return path.join(classifyHolidaySeasonFolder(stem), ...parts.slice(1)).replace(/\\/g, '/');
  }
  if (LEGACY_TOP_TO_EMBROIDERY[first]) {
    parts[0] = LEGACY_TOP_TO_EMBROIDERY[first];
    return parts.join('/');
  }
  return normalized;
}

function classifyCategoryEmbroidery(text) {
  const legacy = classifyLegacy(text);
  return mapLegacyCategory(legacy === 'Misc' ? legacy : mapLegacyCategory(legacy));
}

function targetRelPathForPdf(basename, manifestEntry) {
  const stem = path.basename(basename, path.extname(basename));
  let category = manifestEntry?.category;
  if (category && category !== '?' && category !== 'Misc' && category !== 'Unsorted') {
    category = mapLegacyCategory(category);
    if (category === 'Holiday') {
      return path.join(classifyHolidaySeasonFolder(stem), basename).replace(/\\/g, '/');
    }
    if (category === 'Animals') {
      const sub = manifestEntry.animalSubfolder || classifyAnimalSubfolder(stem);
      return path.join('Animals', sub, basename).replace(/\\/g, '/');
    }
    if (category === 'Reference') {
      return path.join('Books', basename).replace(/\\/g, '/');
    }
    return path.join(category, basename).replace(/\\/g, '/');
  }
  if (manifestEntry?.relPath) {
    const translated = translateManifestRelPath(manifestEntry.relPath);
    if (translated && !translated.startsWith('Misc/') && !translated.startsWith('Unsorted/')) {
      const dir = path.dirname(translated);
      if (dir && dir !== '.') {
        return path.join(dir, basename).replace(/\\/g, '/');
      }
      const top = translated.split('/')[0];
      if (EMBROIDERY_CATEGORY_FOLDERS.includes(top) || top === 'Animals') {
        return translated;
      }
    }
  }
  const root = manifestEntry?.libraryRoot;
  if (!category || category === '?' || category === 'Misc' || category === 'Unsorted') {
    return targetRelPathFromRouting(basename, manifestEntry, root);
  }
  category = mapLegacyCategory(category);
  if (category === 'Holiday') {
    return path.join(classifyHolidaySeasonFolder(stem), basename).replace(/\\/g, '/');
  }
  if (category === 'Misc') {
    return targetRelPathFromRouting(basename, manifestEntry, root);
  }
  if (category === 'Animals') {
    const sub = classifyAnimalSubfolder(stem);
    return path.join('Animals', sub, basename).replace(/\\/g, '/');
  }
  if (category === 'Reference') {
    return path.join('Books', basename).replace(/\\/g, '/');
  }
  return path.join(category, basename).replace(/\\/g, '/');
}

function targetRelPathFromRouting(basename, manifestEntry, root) {
  const { proposeTargetRelPath } = require('./pattern-routing');
  const proposed = proposeTargetRelPath(
    {
      basename,
      relPath: manifestEntry?.relPath,
      displayName: manifestEntry?.displayName,
      pdfTitle: manifestEntry?.pdfTitle,
      root,
    },
    { root }
  );
  return proposed.targetRel;
}

function isEmbroideryCategoryTop(name) {
  return EMBROIDERY_CATEGORY_FOLDERS.includes(name) || name === 'Animals';
}

module.exports = {
  EMBROIDERY_CATEGORY_FOLDERS,
  LEGACY_TOP_TO_EMBROIDERY,
  LEGACY_TOP_FOLDERS,
  mapLegacyCategory,
  classifyHolidaySeasonFolder,
  translateManifestRelPath,
  classifyCategoryEmbroidery,
  targetRelPathForPdf,
  targetRelPathFromRouting,
  isEmbroideryCategoryTop,
};
