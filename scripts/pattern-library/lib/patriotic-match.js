/**
 * USA / patriotic patterns → 4th of July (not generic "american flower").
 */

const PATRIOTIC = [
  /\b4th of july\b/i,
  /\bfourth of july\b/i,
  /\bjuly_4\b/i,
  /\bjuly 4\b/i,
  /\bindependence day\b/i,
  /\bindependence_day\b/i,
  /\bpatriotic\b/i,
  /\b1776\b/,
  /\busa_map\b/i,
  /\bamerican flag\b/i,
  /\bamerican_flag\b/i,
  /\busa_flag\b/i,
  /\blady liberty\b/i,
  /\blady_liberty\b/i,
  /\bstatue of liberty\b/i,
  /\beagle\b/i,
  /\buncle sam\b/i,
  /\bstars and stripes\b/i,
  /\bstars_and_stripes\b/i,
  /\bred white blue\b/i,
  /\bred_white_blue\b/i,
  /\bmemorial day\b/i,
  /\bveterans day\b/i,
  /\bland of the free\b/i,
  /\best\s*1776\b/i,
];

const EXCLUDE = [
  /\bamerican flower\b/i,
  /\bamericanflower\b/i,
  /\b43pdfamericanflower\b/i,
];

function normalize(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[_\-.]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function isPatrioticPattern(text) {
  const hay = normalize(text);
  if (!hay) return false;
  if (EXCLUDE.some((re) => re.test(hay))) return false;
  return PATRIOTIC.some((re) => re.test(hay));
}

module.exports = { isPatrioticPattern };
