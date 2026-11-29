const { CATEGORY_RULES, normalizeForMatch } = require('./keywords');

const TARGET = 'Florals and Plants';

const FLORAL_KEYWORDS = (
  CATEGORY_RULES.find((r) => r.folder === TARGET)?.keywords || []
).concat([
  'peony',
  'marigold',
  'carnation',
  'snowdrop',
  'lotus',
  'herbarium',
  'herbal',
  'foliage',
  'bloom',
  'blooming',
  'petal',
  'garden',
  'meadow',
  'sunflower',
  'poppy',
  'tulip',
  'orchid',
  'lily',
  'violet',
  'hydrangea',
  'daffodil',
  'hibiscus',
  'jasmine',
  'magnolia',
  'pansy',
  'primrose',
  'zinnia',
  'fern',
  'ivy',
  'acorn',
  'artichoke',
  'lemon',
  'cherry',
  'strawberry',
  'blueberry',
]);

const CANON_FLORAL =
  /florals and plants|\/florals\/|floral embroidery|\/flowers\/|houseplant|houseplants|\/botanical|from-embroidery-folder\/Florals/i;

/** Categories that win over a loose floral hint in the filename. */
const CANON_EXCLUDE =
  /\/jewelry\/|jewelry embroidery|keychain patterns|earring patterns|\/animals\/|insect pattern|\/letters\/|alphabet(?!.*floral)/i;

function stemSuggestsFloral(basename) {
  const hay = normalizeForMatch(basename.replace(/\.pdf$/i, ''));
  return FLORAL_KEYWORDS.some((kw) => hay.includes(kw));
}

/** Florals in filename, PDF title, or other combined routing text. */
function textSuggestsFloral(text) {
  const hay = normalizeForMatch(String(text || '').replace(/\.pdf$/gi, ''));
  return FLORAL_KEYWORDS.some((kw) => hay.includes(kw));
}

function isFloralContent(basename, blob) {
  if (isFloralOrPlant({ basename, canonicalRelPath: null })) return true;
  const combined = String(blob || '');
  if (combined && combined !== basename && textSuggestsFloral(combined)) return true;
  return false;
}

function isFloralOrPlant({ basename, canonicalRelPath }) {
  const canon = String(canonicalRelPath || '').replace(/\\/g, '/');
  if (canon && CANON_FLORAL.test(canon)) return true;
  if (canon && CANON_EXCLUDE.test(canon) && !/floral|flower|botanical|plant|lavender|mushroom/i.test(canon)) {
    return stemSuggestsFloral(basename);
  }
  if (canon && CANON_EXCLUDE.test(canon)) return false;
  return stemSuggestsFloral(basename);
}

module.exports = {
  isFloralOrPlant,
  isFloralContent,
  textSuggestsFloral,
  TARGET,
  FLORAL_KEYWORDS,
  CANON_FLORAL,
};
