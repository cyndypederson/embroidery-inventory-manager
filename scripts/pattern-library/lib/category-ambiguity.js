const { CATEGORY_RULES, normalizeForMatch } = require('./keywords');
const { classifyHolidaySeasonFolder } = require('./holiday-season');
const { isHolidayPattern } = require('./holiday-match');

function matchCategoriesForStem(stem) {
  const hay = normalizeForMatch(stem);
  const byFolder = new Map();

  for (const rule of CATEGORY_RULES) {
    for (const kw of rule.keywords) {
      if (hay.includes(kw)) {
        const prev = byFolder.get(rule.folder) || [];
        prev.push(kw);
        byFolder.set(rule.folder, prev);
      }
    }
  }

  if (isHolidayPattern(stem, '')) {
    const season = classifyHolidaySeasonFolder(stem);
    const prev = byFolder.get(season) || [];
    prev.push('(holiday)');
    byFolder.set(season, prev);
  }

  return byFolder;
}

/**
 * Returns null if unambiguous; otherwise { candidateA, candidateB, reason, allCandidates }.
 */
function detectAmbiguity(stem) {
  const byFolder = matchCategoriesForStem(stem);
  if (byFolder.size < 2) return null;

  const ranked = [...byFolder.entries()]
    .map(([folder, keywords]) => ({ folder, count: keywords.length, keywords }))
    .sort((a, b) => b.count - a.count || a.folder.localeCompare(b.folder));

  const top = ranked[0];
  const second = ranked[1];
  if (!second) return null;

  const scoreClose = top.count === second.count || top.count - second.count <= 1;
  if (!scoreClose && top.count >= 2) return null;

  const reason = `keywords: ${top.folder}(${top.keywords.join(',')}) vs ${second.folder}(${second.keywords.join(',')})`;
  return {
    candidateA: top.folder,
    candidateB: second.folder,
    reason,
    allCandidates: ranked.map((r) => r.folder),
  };
}

module.exports = { matchCategoriesForStem, detectAmbiguity };
