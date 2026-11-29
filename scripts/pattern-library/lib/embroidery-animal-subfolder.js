/**
 * Map script subfolder names (hyphenated) to Embroidery Drive folder spellings.
 */
const SCRIPT_TO_EMBROIDERY = {
  Bunnies: 'Bunnies',
  'Dogs-and-cats': 'Dogs and cats',
  'Butterflies-and-moths': 'Butterflies and moths',
  'Farm-animals': 'Farm animals',
  Birds: 'Birds',
  'Bees-and-insects': 'bees and insects',
  'Foxes-and-wolves': 'Foxes and wolves',
  'Deer-and-reindeer': 'Deer-and-reindeer',
  'Fantasy-creatures': 'Fantasy creatures',
  Dinosaurs: 'Dinosaurs',
  Woodland: 'Woodland',
  'Bears-and-woodland': 'Woodland',
  'Fish-and-sea-life': 'Fish and sea-life',
  Safari: 'Safari',
  General: 'General',
};

const EMBROIDERY_TO_SCRIPT = Object.fromEntries(
  Object.entries(SCRIPT_TO_EMBROIDERY).map(([k, v]) => [v.toLowerCase(), k])
);

function toEmbroideryAnimalSubfolder(scriptName) {
  if (!scriptName) return 'General';
  return SCRIPT_TO_EMBROIDERY[scriptName] || scriptName;
}

/** Resolve existing on-disk folder name under Animals/ (case/spacing tolerant). */
function resolveEmbroideryAnimalSubfolderDir(animalsRoot, scriptOrEmbroideryName) {
  const fs = require('fs');
  const preferred = toEmbroideryAnimalSubfolder(scriptOrEmbroideryName);
  if (!fs.existsSync(animalsRoot)) return preferred;
  const entries = fs.readdirSync(animalsRoot, { withFileTypes: true }).filter((e) => e.isDirectory());
  const lower = preferred.toLowerCase();
  for (const e of entries) {
    if (e.name.toLowerCase() === lower) return e.name;
  }
  return preferred;
}

function normalizeTargetRelPath(targetRel) {
  const parts = String(targetRel || '').replace(/\\/g, '/').split('/');
  if (parts[0] !== 'Animals' || parts.length < 3) {
    return targetRel.replace(/\\/g, '/');
  }
  parts[1] = toEmbroideryAnimalSubfolder(parts[1]);
  return parts.join('/');
}

module.exports = {
  SCRIPT_TO_EMBROIDERY,
  toEmbroideryAnimalSubfolder,
  resolveEmbroideryAnimalSubfolderDir,
  normalizeTargetRelPath,
};
