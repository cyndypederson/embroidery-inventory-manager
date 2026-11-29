/**
 * Route patterns that would otherwise stay in Unsorted/ (opaque shop names).
 */
function normalize(text) {
  return String(text || '')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .replace(/[_\-.]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function compact(text) {
  return normalize(text).replace(/\s/g, '');
}

/**
 * @returns {{ folder: string, reason: string } | null}
 */
function resolveUnsorted(basename, blob) {
  const c = compact(`${basename} ${blob || ''}`);
  const hay = normalize(`${basename} ${blob || ''}`);

  if (/yogaposition|yoga_position/.test(c)) {
    return { folder: 'Love', reason: 'unsorted_yoga_wellness' };
  }
  if (/letgodfixit/.test(c)) {
    return { folder: 'Love', reason: 'unsorted_inspirational' };
  }
  if (/mansheart/.test(c)) {
    return { folder: 'Love', reason: 'unsorted_love_quote' };
  }
  if (/iwontberemembered|wontberemembered/.test(c)) {
    return { folder: 'Snarky', reason: 'unsorted_snark' };
  }
  if (/behold/.test(c) && !/beholden/.test(hay)) {
    return { folder: 'Books/Quotes', reason: 'unsorted_quote' };
  }
  if (/horseshoe|luckyhorse/.test(c)) {
    return { folder: 'Adventure & Travel', reason: 'unsorted_western_luck' };
  }
  if (/daisies.*boot|daisy.*boot/.test(c) || /daisiesboots/.test(c)) {
    return { folder: 'Florals and Plants', reason: 'unsorted_floral_boots' };
  }
  if (/boots/.test(hay) && (/dais|floral|flower/.test(hay))) {
    return { folder: 'Florals and Plants', reason: 'unsorted_floral_boots' };
  }

  return null;
}

module.exports = { resolveUnsorted };
