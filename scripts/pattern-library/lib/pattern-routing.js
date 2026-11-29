const path = require('path');
const { isSnarkyQuote, isAffirmationQuote, isPunQuote, isLoveQuote } = require('./quote-tone');
const { isPatrioticPattern } = require('./patriotic-match');
const { isMediaCharacterPattern, isGenericPortrait } = require('./media-character-match');
const { bookLiteraryTarget } = require('./book-literary-match');
const { classifyCategory, normalizeForMatch } = require('./keywords');
const { classifyHolidaySeasonFolder } = require('./holiday-season');
const { classifyAnimalSubfolder } = require('./animal-subfolders');
const { isHolidayPattern } = require('./holiday-match');
const { loadCategoryOverrides, matchOverride } = require('./category-overrides');
const { juneLayoutTarget, mergeInventorySubpath } = require('./june-layout');
const { resolveUnsorted } = require('./unsorted-evict');
const { isLetterPatternBasename } = require('./letter-patterns');

function combineText(ctx) {
  const parts = [ctx.basename, ctx.stem, ctx.displayName, ctx.pdfTitle].filter(Boolean);
  return parts.join(' ');
}

function isGhostForward(text) {
  const hay = normalizeForMatch(text);
  if (/\bcute ghost\b/.test(hay) || /\bghost girl\b/.test(hay)) return true;
  if (/\bghost\b/.test(hay) && !/\bghost pepper\b/.test(hay)) {
    if (/\bhalloween\b/.test(hay) || /\bspooky\b/.test(hay) || /\b10_ghost\b/.test(hay)) return true;
  }
  return false;
}

function isFloralCowboy(text) {
  const hay = normalizeForMatch(text);
  return (
    (/\bcowboy\b/.test(hay) || /\bcowgirl\b/.test(hay) || /\bcowboy boot\b/.test(hay)) &&
    (/\bfloral\b/.test(hay) || /\bflower\b/.test(hay) || /\bbotanical\b/.test(hay))
  );
}

function isWesternScene(text) {
  const hay = normalizeForMatch(text);
  return (
    /\bcowboy\b/.test(hay) ||
    /\bcowgirl\b/.test(hay) ||
    /\bwestern\b/.test(hay) ||
    /\brodeo\b/.test(hay)
  );
}

function themeCategory(text) {
  const cat = classifyCategory(text);
  if (cat === 'Misc') return null;
  if (cat === 'Holiday') return classifyHolidaySeasonFolder(text);
  return cat;
}

function buildRelPath(folder, basename, category) {
  const base = path.basename(basename);
  if (folder === 'Books/Quotes') {
    return path.join('Books', 'Quotes', base).replace(/\\/g, '/');
  }
  if (category === 'Animals') {
    const stem = path.basename(base, path.extname(base));
    const sub = classifyAnimalSubfolder(stem);
    return path.join('Animals', sub, base).replace(/\\/g, '/');
  }
  return path.join(folder, base).replace(/\\/g, '/');
}

/**
 * @param {object} ctx
 * @param {string} ctx.basename
 * @param {string} [ctx.relPath]
 * @param {string} [ctx.displayName]
 * @param {string} [ctx.pdfTitle]
 * @param {string} [ctx.root] library root for overrides csv
 */
function proposeTargetRelPath(ctx, options = {}) {
  const basename = ctx.basename || '';
  const stem = path.basename(basename, path.extname(basename));
  const blob = combineText({ ...ctx, stem });

  const root = options.root || ctx.root;
  if (root) {
    const ov = matchOverride(loadCategoryOverrides(root), ctx.relPath || '', basename);
    if (ov) {
      return {
        targetRel: path.join(ov.targetDir, basename).replace(/\\/g, '/'),
        reason: `override:${ov.note || ov.match}`,
        confidence: 'high',
        topFolder: ov.targetDir.split('/')[0],
      };
    }
  }

  if (isLetterPatternBasename(basename)) {
    return {
      targetRel: buildRelPath('Letters', basename),
      reason: 'letter_pattern',
      confidence: 'high',
      topFolder: 'Letters',
    };
  }

  const relPath = (ctx.relPath || '').replace(/\\/g, '/');
  const juneHit = juneLayoutTarget(basename, relPath, blob);
  if (juneHit) {
    let targetRel = path.join(juneHit.folder, basename).replace(/\\/g, '/');
    if (options.baselineRel) {
      targetRel = mergeInventorySubpath(targetRel, options.baselineRel);
    }
    return {
      targetRel,
      reason: juneHit.reason,
      confidence: 'high',
      topFolder: juneHit.folder,
    };
  }

  if (isSnarkyQuote(blob)) {
    return {
      targetRel: buildRelPath('Snarky', basename),
      reason: 'snarky_tone',
      confidence: 'high',
      topFolder: 'Snarky',
    };
  }

  if (isPatrioticPattern(blob)) {
    return {
      targetRel: buildRelPath('4th of July', basename),
      reason: 'patriotic',
      confidence: 'high',
      topFolder: '4th of July',
    };
  }

  if (isMediaCharacterPattern(blob)) {
    return {
      targetRel: buildRelPath('Characters', basename),
      reason: 'media_ip',
      confidence: 'high',
      topFolder: 'Characters',
    };
  }

  const bookHit = bookLiteraryTarget(blob, basename);
  if (bookHit) {
    return {
      targetRel: buildRelPath(bookHit.folder, basename),
      reason: bookHit.reason,
      confidence: 'high',
      topFolder: 'Books',
    };
  }

  if (isAffirmationQuote(blob) || isLoveQuote(blob)) {
    return {
      targetRel: buildRelPath('Love', basename),
      reason: isAffirmationQuote(blob) ? 'affirmation' : 'love_quote',
      confidence: 'high',
      topFolder: 'Love',
    };
  }

  if (isPunQuote(blob)) {
    return {
      targetRel: buildRelPath('Books/Quotes', basename),
      reason: 'pun_quote',
      confidence: 'high',
      topFolder: 'Books',
    };
  }

  if (isGhostForward(blob)) {
    return {
      targetRel: buildRelPath('Fall & Halloween', basename),
      reason: 'ghost_halloween',
      confidence: 'medium',
      topFolder: 'Fall & Halloween',
    };
  }

  if (isFloralCowboy(blob)) {
    return {
      targetRel: buildRelPath('Florals and Plants', basename),
      reason: 'floral_cowboy',
      confidence: 'medium',
      topFolder: 'Florals and Plants',
    };
  }

  if (isWesternScene(blob)) {
    return {
      targetRel: buildRelPath('Adventure & Travel', basename),
      reason: 'western',
      confidence: 'medium',
      topFolder: 'Adventure & Travel',
    };
  }

  if (isGenericPortrait(blob)) {
    const spread = themeCategory(blob);
    if (spread) {
      return {
        targetRel: buildRelPath(spread, basename, spread === 'Animals' ? 'Animals' : null),
        reason: 'portrait_spread_theme',
        confidence: 'medium',
        topFolder: spread.split('/')[0],
      };
    }
  }

  if (isHolidayPattern(stem, blob)) {
    const season = classifyHolidaySeasonFolder(stem);
    return {
      targetRel: buildRelPath(season, basename),
      reason: 'holiday',
      confidence: 'medium',
      topFolder: season,
    };
  }

  const cat = themeCategory(blob);
  if (cat) {
    let targetRel = buildRelPath(cat, basename, cat === 'Animals' ? 'Animals' : null);
    if (options.baselineRel) {
      targetRel = mergeInventorySubpath(targetRel, options.baselineRel);
    }
    return {
      targetRel,
      reason: 'theme_keywords',
      confidence: 'medium',
      topFolder: cat.split('/')[0],
    };
  }

  const inSnarky = (ctx.relPath || '').replace(/\\/g, '/').startsWith('Snarky/');
  if (inSnarky && !isSnarkyQuote(blob)) {
    return {
      targetRel: path.join('Unsorted', basename).replace(/\\/g, '/'),
      reason: 'snarky_eviction_unclassified',
      confidence: 'medium',
      topFolder: 'Unsorted',
    };
  }

  const unsortedHit = resolveUnsorted(basename, blob);
  if (unsortedHit) {
    let targetRel = path.join(unsortedHit.folder, basename).replace(/\\/g, '/');
    if (options.baselineRel) {
      targetRel = mergeInventorySubpath(targetRel, options.baselineRel);
    }
    return {
      targetRel,
      reason: unsortedHit.reason,
      confidence: 'high',
      topFolder: unsortedHit.folder.split('/')[0],
    };
  }

  return {
    targetRel: path.join('Unsorted', basename).replace(/\\/g, '/'),
    reason: 'unclassified',
    confidence: 'low',
    topFolder: 'Unsorted',
  };
}

function topFolderFromRel(rel) {
  const parts = rel.replace(/\\/g, '/').split('/');
  return parts[0] || '';
}

module.exports = {
  proposeTargetRelPath,
  topFolderFromRel,
  combineText,
};
