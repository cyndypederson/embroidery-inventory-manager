/**
 * Detect letter / monogram / alphabet embroidery patterns from a filename stem.
 */

/** Theme_Letter shop naming — one alphabetic letter per file. */
function isAlphabeticLetterBasename(basename) {
  const name = String(basename);
  if (/^[A-Za-z]\.pdf$/i.test(name)) return true;
  if (/^[A-Za-z]+_[A-Z]_TheUnraveledThreads\.pdf$/i.test(name)) return true;
  if (/^\d+[A-Z]-poinsettia[A-Z]\.pdf$/i.test(name)) return true;
  return false;
}

/** Corner / monogram bookmarks (often filed under Books); not themed scene bookmarks. */
function isAlphabetBookmarkBasename(basename) {
  const stem = String(basename).replace(/\.[^.]+$/i, '');
  const lower = stem.toLowerCase();
  const spaced = lower.replace(/[_-]+/g, ' ');
  if (!/\bbookmark/.test(spaced)) return false;
  if (/snowflake|zodiac|floral|fox|wolf|butterfly|animal|napkin|christmas tree|halloween/i.test(spaced)) {
    return false;
  }
  if (/bookmark_corner|corner_bookmark/.test(lower)) return true;
  if (/personalized_corner_bookmark/.test(lower)) return true;
  if (/letter|alphabet|monogram|initial|calligraphy/.test(spaced)) return true;
  if (/^bookmark\d+$/i.test(stem)) return true;
  return false;
}

function isLetterPatternBasename(basename) {
  if (isAlphabeticLetterBasename(basename)) return true;
  if (isAlphabetBookmarkBasename(basename)) return true;

  const stem = String(basename).replace(/\.[^.]+$/i, '');
  const lower = stem.toLowerCase();
  const spaced = lower.replace(/[_-]+/g, ' ');

  if (/\bmonograms?\b/.test(spaced)) return true;
  if (/\balphabets?\b/.test(spaced)) return true;
  if (/\blettering\b/.test(spaced)) return true;
  if (/\binitials?\b/.test(spaced)) return true;
  if (/\babc\b/.test(spaced)) return true;
  if (/\ba to z\b/.test(spaced)) return true;
  if (/\bcalligraphy alphabet\b/.test(spaced)) return true;

  // Single-letter files: floral_letter_a, valentine_letter_m, 13_purple_floral_letter_m
  if (/[_-]letter[_-][a-z]\b/.test(lower)) return true;
  if (/[_-]letter_[a-z]_/.test(lower)) return true;
  if (/^letter[_-][a-z]\b/.test(lower)) return true;

  // Alphabet SKU / bundle names
  if (/[-_]alpha\b/.test(lower)) return true;
  if (/\balpha[-_]/.test(lower)) return true;
  if (/wreath[-_]alpha\b/.test(lower)) return true;
  if (/[-_]alphabet\b/.test(lower)) return true;
  if (/\balphabet[-_]/.test(lower)) return true;

  // e.g. x_christmas_letter_2_pattern, w_valentine_letter_2_pattern
  if (/[_-][a-z]_valentine_letter\b/.test(lower)) return true;
  if (/valentine_letter/.test(lower)) return true;
  if (/christmas_letter/.test(lower)) return true;

  // Full alphabet in one file (e.g. glasses_floral_letter_all_size)
  if (/[_-]letter[_-]all/.test(lower)) return true;

  return false;
}

module.exports = {
  isLetterPatternBasename,
  isAlphabeticLetterBasename,
  isAlphabetBookmarkBasename,
};
