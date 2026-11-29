/**
 * June 2026 Patterns-project rules (filename + bundle logic from Drive organize pass).
 * CLIP/thumbnail checks lived in Patterns/; this port uses names and paths only.
 */

const { isFloralContent } = require('./floral-match');
const { classifyCategory } = require('./keywords');
const { titleHintTopFolder } = require('./canonical-top-folder');

function normalize(text) {
  const raw = String(text || '');
  return raw
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .replace(/[_\-.]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function compact(text) {
  return normalize(text).replace(/\s/g, '');
}

/** "Cottage" / "cottage core" / cottagecore in filename or PDF text → Cottage Core (unless floral or pumpkin/bat). */
function isCottageCoreName(text) {
  const hay = normalize(text);
  const c = compact(text);
  if (!hay) return false;
  if (/\bcottage core\b/.test(hay)) return true;
  if (/\bcottage\b/.test(hay)) return true;
  if (/cottagecore/.test(c)) return true;
  return false;
}

/** Pumpkins and bats beat cottage-core keep (filename or PDF text). */
function isPumpkinOrBatContent(basename, blob) {
  const hay = normalize(`${basename} ${blob || ''}`);
  const c = compact(`${basename} ${blob || ''}`);
  if (/pumpkin/.test(hay)) return true;
  if (/\bbats?\b/.test(hay)) return true;
  if (/andbats|andbat|_bats|batsand/.test(c)) return true;
  return false;
}

function isMiniEmbroideryMisfiledInCottage(basename, relPath) {
  const rel = String(relPath || '').replace(/\\/g, '/');
  return rel.startsWith('Cottage Core/') && /^\d{3,4}_mini_embroidery\.pdf$/i.test(basename);
}

/** Clothing placements, cozy rooms, sewing — stay in Cottage Core when already filed there. */
function isCottageCoreInPlaceKeep(basename) {
  const c = compact(basename);
  const hay = normalize(basename);
  if (/jeanspocket|tshirtpocket|totebag|baseballembroidery/.test(c)) return true;
  if (/sewingmachine|vintagesewing/.test(c)) return true;
  if (
    /bathroom|laundry|kitchen|terrace|lounge|balcony|breakfast|makeup|musicroom|outhouse|landscape|climberscene/.test(
      c
    )
  )
    return true;
  if (/^\d{4}(terrace|lounge|balcony|street|breakfast|makeup)/.test(c)) return true;
  if (/bodysuit|teeembroidery|kitchenprd|msas|untitleddesign/.test(c)) return true;
  if (/^sas\d|^sas_\d/.test(c)) return true;
  return false;
}

/** Halloween themes for PDFs stranded in Cottage Core/ without cottage in the name. */
function isCottageHalloweenEvict(basename, blob) {
  if (isPumpkinOrBatContent(basename, blob)) return true;
  const c = compact(`${basename} ${blob || ''}`);
  const hay = normalize(`${basename} ${blob || ''}`);
  if (/spooky|halloween/.test(c)) return true;
  if (/\bghost\b/.test(hay) && !/ghost pepper/.test(hay)) return true;
  if (/trainandghost/.test(c)) return true;
  return false;
}

/** Files already in Cottage Core/ without "cottage" in the name (bulk shop dumps). */
function cottageCoreNonNameEvict(basename, blob) {
  if (isCottageCoreInPlaceKeep(basename)) return null;
  if (isCottageCoreName(blob || basename)) return null;
  if (isFloralContent(basename, blob)) {
    return { folder: 'Florals and Plants', reason: 'june_cottage_evict_floral' };
  }
  if (isCottageHalloweenEvict(basename, blob)) {
    return { folder: 'Fall & Halloween', reason: 'june_cottage_evict_halloween' };
  }
  if (/stepby|step by step|instruction|youcan|mental health|mindful pattern/i.test(blob)) {
    return { folder: 'Books', reason: 'june_cottage_evict_guide' };
  }
  const hint = titleHintTopFolder(blob || basename);
  if (hint && hint !== 'Cottage Core') {
    return { folder: hint, reason: 'june_cottage_evict_title_hint' };
  }
  const cat = classifyCategory(blob);
  if (cat && cat !== 'Misc') {
    return { folder: cat, reason: 'june_cottage_evict_theme' };
  }
  return null;
}

const PEOPLE_BUNDLE_PREFIXES = [
  /^softcore[\s_]*aesthetics/i,
  /^10 modern lineart/i,
  /^ball_gown_theunraveledthreads/i,
];

const PEOPLE_IN_ANIMALS_RE =
  /\b(girl|boy|woman|women|portrait|people|person|human|maiden|princess|ballerina|bride|groom|couple|pinup|pin up|cat girl|catgirl)\b|cat-?girl/i;

const PEOPLE_IN_ANIMALS_EXCLUDE =
  /ladybug|fox family|bat family|manta ray|flower hen|floral hen|geometric animals/i;

function isJunePeopleBundle(basename) {
  const stem = basename.replace(/\.pdf$/i, '');
  if (PEOPLE_BUNDLE_PREFIXES.some((re) => re.test(stem) || re.test(basename))) return true;
  if (/^85 patterns\.pdf$/i.test(basename)) return true;
  if (/butterfly_girl|cat_portrait|girl_with_a_plant|cat_girl/i.test(basename)) return true;
  return false;
}

function isPersonMisfiledInAnimals(basename, relPath) {
  const rel = String(relPath || '').replace(/\\/g, '/');
  if (/butterfly_girl|girl_with_a_plant|cat_portrait|cat_girl/i.test(basename)) {
    return rel.startsWith('Animals/');
  }
  if (!rel.startsWith('Animals/')) return false;
  const hay = `${basename} ${normalize(basename)}`;
  if (PEOPLE_IN_ANIMALS_EXCLUDE.test(hay)) return false;
  if (/cat-?girl/i.test(basename)) return true;
  return PEOPLE_IN_ANIMALS_RE.test(hay);
}

function isEnchantedGirlhood(basename) {
  return /^enchanted girlhood/i.test(basename);
}

/** Modern Folk_005 was a bird piece stranded in Animals → Florals with the bundle. */
function isModernFolk005InAnimals(basename, relPath) {
  const rel = String(relPath || '').replace(/\\/g, '/');
  return rel.startsWith('Animals/') && /^modern folk_005\.pdf$/i.test(basename);
}

/**
 * @returns {{ folder: string, reason: string } | null}
 */
function juneLayoutTarget(basename, relPath, blob) {
  const text = blob || basename;
  const rel = String(relPath || '').replace(/\\/g, '/');
  const inCottageFolder = rel.startsWith('Cottage Core/');
  const cottageTagged = isCottageCoreName(text);

  if (cottageTagged || inCottageFolder) {
    if (isFloralContent(basename, text)) {
      return { folder: 'Florals and Plants', reason: 'june_floral_over_cottage' };
    }
    if (isPumpkinOrBatContent(basename, text)) {
      return { folder: 'Fall & Halloween', reason: 'june_pumpkin_bat_over_cottage' };
    }
    if (cottageTagged) {
      return { folder: 'Cottage Core', reason: 'june_cottage_name_or_pdf' };
    }
  }
  if (isMiniEmbroideryMisfiledInCottage(basename, relPath)) {
    return { folder: 'Florals and Plants', reason: 'june_cottage_evict_mini_embroidery' };
  }
  if (isEnchantedGirlhood(basename)) {
    return { folder: 'Baby & Kids', reason: 'june_enchanted_girlhood' };
  }
  if (isModernFolk005InAnimals(basename, relPath)) {
    return { folder: 'Florals and Plants', reason: 'june_modern_folk_005' };
  }
  if (isJunePeopleBundle(basename) || isPersonMisfiledInAnimals(basename, relPath)) {
    return { folder: 'Characters', reason: 'june_people_characters' };
  }
  if (rel.startsWith('Cottage Core/')) {
    const evict = cottageCoreNonNameEvict(basename, text);
    if (evict) return evict;
    if (isCottageCoreInPlaceKeep(basename)) {
      return { folder: 'Cottage Core', reason: 'june_cottage_keep_in_place' };
    }
    return { folder: 'Cottage Core', reason: 'june_cottage_keep_default' };
  }
  return null;
}

/**
 * Keep Oct 10 (or other) deeper paths when top folder matches and June didn't change category.
 */
function mergeInventorySubpath(proposedRel, baselineRel) {
  if (!baselineRel || !proposedRel) return proposedRel;
  const prop = proposedRel.replace(/\\/g, '/');
  const base = baselineRel.replace(/\\/g, '/');
  const propParts = prop.split('/');
  const baseParts = base.split('/');
  if (propParts[0] !== baseParts[0]) return prop;
  if (baseParts.length <= propParts.length) return prop;
  const basename = propParts[propParts.length - 1];
  if (baseParts[baseParts.length - 1] !== basename) return prop;
  return base;
}

module.exports = {
  isCottageCoreName,
  isPumpkinOrBatContent,
  isCottageCoreInPlaceKeep,
  isCottageHalloweenEvict,
  juneLayoutTarget,
  mergeInventorySubpath,
};
