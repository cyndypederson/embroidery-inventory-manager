/**
 * TV / film / named pop-culture IP → Characters (not generic girl/lady portraits).
 */

const MEDIA_IP = [
  /\bgilmore\b/i,
  /gilmore\s*girls/i,
  /gilmoregirls/i,
  /\bschitt'?s?\s*creek\b/i,
  /\bschitts\s*creek\b/i,
  /\blabubu\b/i,
  /\blafufu\b/i,
  /\bdisney\b/i,
  /\bmickey\b/i,
  /\bminnie\b/i,
  /\bharry potter\b/i,
  /\bharry_potter\b/i,
  /\bhpwinged\b/i,
  /\bhogwarts\b/i,
  /\bsnapes?\b/i,
  /\bdwight\s*schrute\b/i,
  /\bgoblin king\b/i,
  /\blabyrinth\b/i,
  /\bthe office\b/i,
  /\bstar wars\b/i,
  /\bstar_wars\b/i,
  /\bmandalorian\b/i,
  /\bgrogu\b/i,
  /\bmarvel\b/i,
  /\bspider-?man\b/i,
  /\bbatman\b/i,
  /\bsuperman\b/i,
  /\bbarbie\b/i,
  /\bbeatles\b/i,
  /\btaylor swift\b/i,
  /\bstranger things\b/i,
  /\bfriends\s*tv\b/i,
  /\bgrinch\b/i,
  /\bdr\.?\s*seuss\b/i,
  /\bgrinch\b/i,
  /\bstudio ghibli\b/i,
  /\btotoro\b/i,
  /\bhello kitty\b/i,
  /\bsanrio\b/i,
  /\bpokemon\b/i,
  /\bpikachu\b/i,
  /\bpeanuts\b/i,
  /\bsnoopy\b/i,
  /\bcharlie brown\b/i,
  /\bwednesday addams\b/i,
  /\baddams family\b/i,
  /\bbridgerton\b/i,
  /\boutlander\b/i,
  /\bgame of thrones\b/i,
  /\bgot\b/i,
  /\bwalking dead\b/i,
  /\brick and morty\b/i,
  /\bsimpsons\b/i,
  /\bfuturama\b/i,
  /\bspongebob\b/i,
  /\bshrek\b/i,
  /\bfrozen\b/i,
  /\belsa\b/i,
  /\bmoana\b/i,
  /\blilo\s*(and|&)\s*stitch\b/i,
  /\blilo_stitch\b/i,
  /\btv show gazebo\b/i,
];

const GENERIC_PORTRAIT = [
  /^girl_and_/i,
  /^girl and /i,
  /\bgirl_and_(cherries|lemons|oranges|mango|watermelon|drink)\b/i,
  /\bvintage_lady\b/i,
  /\bmodern_lineart\b/i,
  /^\d+_girl\b/i,
  /^\d+_woman\b/i,
  /\bsweet_girls\b/i,
  /\bgirl_and_glasses\b/i,
];

function normalize(text) {
  const raw = String(text || '');
  return raw
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .replace(/[_\-.]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function isGenericPortrait(text) {
  const raw = String(text || '');
  return GENERIC_PORTRAIT.some((re) => re.test(raw) || re.test(normalize(raw)));
}

function isMediaCharacterPattern(text) {
  const hay = normalize(text);
  if (!hay) return false;
  if (isGenericPortrait(text)) return false;
  if (MEDIA_IP.some((re) => re.test(hay))) return true;
  const compact = hay.replace(/\s/g, '');
  return /\bdwightschrute\b/i.test(compact) || /\bgoblinking\b/i.test(compact);
}

module.exports = { isMediaCharacterPattern, isGenericPortrait, MEDIA_IP };
