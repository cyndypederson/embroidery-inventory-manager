const path = require('path');

/** Holiday words in pattern filename (stem). */
const TITLE_KEYWORDS = [
  'christmas',
  'xmas',
  'noel',
  'nativity',
  'santa',
  'advent',
  'gothmas',
  'd4xmas',
  'easter',
  'halloween',
  'thanksgiving',
  'valentine',
  'valentines',
  'mothers_day',
  'mother_s_day',
  'fathers_day',
  'father_s_day',
  'st_patrick',
  'hanukkah',
  'kwanzaa',
  'new_year',
  'new_years',
  '12_days',
  'twelve_days',
  'calling_birds',
  'winterbird',
  'winter_bird',
  'winter_fox',
  'winter_reindeer',
  'spooky',
  'autumn_halloween',
  'skeleton_reindeer',
  'candlelight_cathedral_noel',
  'fourth_of_july',
  'july_4',
  'independence_day',
  'holiday',
];

/** Canonical source path segments (whole-shop / unprocessed folders). */
const CANONICAL_PATH_MARKERS = [
  'christmas',
  'halloween',
  'autumn halloween',
  'easter',
  'thanksgiving',
  'valentine',
  'winter & christmas',
  'winter and christmas',
  '12 days of christmas',
  '/holidays/',
  'mothers day',
  'mother\'s day',
  'fathers day',
  'st patrick',
  'hanukkah',
  'fourth of july',
  'spring & summer/05 spring bunny', // no - skip vague
];

function normalizeHay(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[_\-.]+/g, ' ');
}

function titleHasHoliday(stem) {
  const hay = normalizeHay(stem).replace(/\s+/g, '_');
  return TITLE_KEYWORDS.some((kw) => hay.includes(kw));
}

function canonicalHasHoliday(canonRelPath) {
  if (!canonRelPath) return false;
  const c = String(canonRelPath).toLowerCase().replace(/\\/g, '/');
  return CANONICAL_PATH_MARKERS.some((m) => c.includes(m));
}

function isHolidayPattern(stem, canonicalRelPath) {
  return titleHasHoliday(stem) || canonicalHasHoliday(canonicalRelPath);
}

function holidayReason(stem, canonicalRelPath) {
  if (titleHasHoliday(stem)) return 'title';
  if (canonicalHasHoliday(canonicalRelPath)) return 'canonical_path';
  return null;
}

module.exports = {
  TITLE_KEYWORDS,
  CANONICAL_PATH_MARKERS,
  titleHasHoliday,
  canonicalHasHoliday,
  isHolidayPattern,
  holidayReason,
};
