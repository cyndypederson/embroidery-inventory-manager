/**
 * Distinguish subversive/snarky quote patterns from positive affirmations.
 * Used for routing — not for judging taste.
 */

const SNARK_PATTERNS = [
  /\bf+u+c+k/i,
  /\bf\*+c+k/i,
  /\bfck/i,
  /\bfcking/i,
  /\bsh+i+t/i,
  /\bsh\*+t/i,
  /\bbitch/i,
  /\basshole/i,
  /\bdamn\b/i,
  /\bhell\b/i,
  /\bsnark/i,
  /\bsarcas/i,
  /\bsarcastic/i,
  /\bsubvers/i,
  /\bew people\b/i,
  /\bstupid\b/i,
  /\bcalm down\b/i,
  /\buterus\b/i,
  /\bmiddle finger/i,
  /\bprofan/i,
  /\bi will cut you\b/i,
  /\bgangster\b/i,
  /\btrue crime\b/i,
  /\bdateline\b/i,
  /\bplease don'?t be stupid\b/i,
  /\bhome sweet f/i,
  /\bhomesweetf/i,
  /\biwillpdf/i,
  /\bi will cut/i,
  /\bplease leave by nine\b/i,
  /\bdamn it feels good\b/i,
  /\bnot a pretty face\b/i,
  /\bhoe of all hobbies\b/i,
  /\bjack of all trades\b/i,
  /\bmeitoff\b/i,
  /\bgetstitchdone\b/i,
  /\bfunny50\b/i,
  /\btodd and margo\b/i,
  /\btoddandmargo\b/i,
  /\bi don'?t know,?\s*margo\b/i,
  /\bshitter'?s full\b/i,
  /\bshitters full\b/i,
  /\bhallelujah,?\s*holy shit\b/i,
  /\beat my rubber\b/i,
  /\bjelly of the month\b/i,
  /\bchristmas vacation\b/i,
  /\bnational lampoon\b/i,
];

const AFFIRMATION_PATTERNS = [
  /\baffirmation/i,
  /\bpositive affirmation/i,
  /\bself[- ]?love\b/i,
  /\bself[- ]?care\b/i,
  /\byou are enough\b/i,
  /\byou'?re enough\b/i,
  /\bbelieve in yourself\b/i,
  /\bchoose joy\b/i,
  /\bchoose happiness\b/i,
  /\bgrateful\b/i,
  /\bgratitude\b/i,
  /\bblessed\b/i,
  /\bworthy\b/i,
  /\bempower/i,
  /\bmanifest\b/i,
  /\bgood vibes\b/i,
  /\bkindness\b/i,
  /\bbe kind\b/i,
  /\bdream big\b/i,
  /\bshine bright\b/i,
  /\bstrong enough\b/i,
  /\bbeautiful soul\b/i,
  /\bgrowth mindset\b/i,
  /\bbreathe\b/i,
  /\binhale (?:the )?good\b/i,
  /\bpeace and love\b/i,
  /\blive laugh love\b/i,
  /\bhappy place\b/i,
  /\bmotivat/i,
  /\binspirational\b/i,
  /\b_you_are_/i,
  /\byouareenough\b/i,
  /\bquotes?\s+bundle\b/i,
  /^\d+_affirmation\b/i,
  /^\d+_affirmation\b/i,
  /_affirmation\.pdf$/i,
  /\bbe positive\b/i,
  /\bbe_positive\b/i,
  /\bkeep growing\b/i,
  /\bkeep_growing\b/i,
  /\binhale exhale\b/i,
  /\binhaleexhale\b/i,
  /\bchakra\b/i,
  /\bcarry yourself\b/i,
  /\bcarryyourself\b/i,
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

/** Compressed shop PDF names (no spaces) — profanity / insult cues. */
const SNARK_SUBSTRING = [
  'fuck',
  'fcking',
  'fckyou',
  'fvck',
  'bullshit',
  'talkshit',
  'eatshit',
  'shitshow',
  'bitch',
  'asshole',
  'cunt',
  'fuckoff',
  'fuckery',
  'fucking',
  'gofuck',
  'ewpeople',
  'ew people',
  'truecrime',
  'true crime',
  'toasterbath',
  'toaster bath',
  'meitoff',
  'getstitchdone',
  'saltyp',
  'saltybitch',
  'dontbeabutt',
  'peoplearestupid',
  'people are stupid',
  'disrespectful',
  'sprinklepetty',
  'iwillcut',
  'notprettyface',
  'jackofalltrades',
  'gangster',
  'racist',
  'dissent',
  'calmdown',
  'stupid',
  'snarky',
  'subvers',
  'middlefinger',
  'homesweetf',
  'mentalstability',
  'imnotbossy',
  'dontdocoke',
  'hardthingsbutnottoday',
  'deadtome',
  'inabagandunderwater',
  'likemymen',
  'somanywrongthings',
  'despite the look',
  'despiteethelook',
  'ifyouseeme',
  'anythingyoucando',
  'talkshitaboutyou',
  'yieldtodisrespectful',
  'buttembroidery',
  'cokeinthebathroom',
  'onceidefeat',
  'chemicalimbalance',
  'justaprettyface',
  'toddandmargo',
  'idontknowmargo',
  'shittersfull',
  'shitterswasfull',
  'hallelujahholyshit',
  'eatmyrubber',
  'jellyofthemonth',
  'christmasvacation',
  'griswold',
  'cousineddie',
];

function isSnarkyQuote(text) {
  const hay = normalize(text);
  if (!hay) return false;
  if (SNARK_PATTERNS.some((re) => re.test(hay))) return true;
  const compact = hay.replace(/\s/g, '');
  if (SNARK_SUBSTRING.some((s) => compact.includes(s.replace(/\s/g, '')))) {
    if (isPunQuote(text)) return false;
    return true;
  }
  if (/\btism\b/i.test(hay) || /\/tism\.pdf$/i.test(String(text))) return true;
  if (/\bhell\b/i.test(hay) && !/\b(?:shell|hello|seashell|baptism)\b/i.test(hay)) return true;
  return false;
}

const PUN_PATTERNS = [
  /\bdie hard\b/i,
  /\bdiehard\b/i,
  /\bson of a nutcracker\b/i,
  /\bsonofa?nutcracker\b/i,
  /\bcreepinitreal\b/i,
  /\bcreep init real\b/i,
  /\bhome is where the snacks\b/i,
  /\bhomeiswherethesnacks\b/i,
  /\bits odd we were taught\b/i,
  /\bdisgruntled pelican\b/i,
  /\bdisgruntledpelican\b/i,
  /\bchromosome\b/i,
  /\bibeknowin\b/i,
  /\bdilly dilly\b/i,
  /\bdilly\b/i,
  /\bfortune cookie\b/i,
  /\bfortune\b/i,
  /\breading girl\b/i,
  /\breadinggirl\b/i,
  /\bfluffy fruitloops\b/i,
  /\bfluffyfruitloops\b/i,
];

const PUN_COMPACT = [
  'diehard',
  'sonofanutcracker',
  'creepinitreal',
  'homeiswherethesnacks',
  'itsoddweweretaught',
  'disgruntledpelican',
  'chromosome',
  'ibeknowin',
  'fluffyfruitloops',
  'readinggirl',
];

function isPunQuote(text) {
  const hay = normalize(text);
  if (!hay) return false;
  if (PUN_PATTERNS.some((re) => re.test(hay))) return true;
  const compact = hay.replace(/\s/g, '');
  return PUN_COMPACT.some((s) => compact.includes(s));
}

const LOVE_QUOTE_PATTERNS = [
  /\bhome sweet home\b/i,
  /\bhome_sweet_home\b/i,
  /\blive laugh love\b/i,
  /\blove quote\b/i,
  /\bromantic\b/i,
  /\bvalentine quote\b/i,
  /\bbe mine\b/i,
  /\bhappy camper\b/i,
  /\bhappycamper\b/i,
  /\bmans heart\b/i,
  /\bmansheart\b/i,
];

function isLoveQuote(text) {
  const hay = normalize(text);
  if (!hay || isSnarkyQuote(text)) return false;
  if (isAffirmationQuote(text)) return true;
  return LOVE_QUOTE_PATTERNS.some((re) => re.test(hay));
}

function isAffirmationQuote(text) {
  const hay = normalize(text);
  if (!hay) return false;
  if (isSnarkyQuote(text)) return false;
  return AFFIRMATION_PATTERNS.some((re) => re.test(hay));
}

/** Top folder for text-forward designs, or null if not quote-like. */
function quoteToneFolder(text) {
  if (isSnarkyQuote(text)) return 'Snarky';
  if (isAffirmationQuote(text)) return 'Love';
  return null;
}

module.exports = {
  SNARK_PATTERNS,
  AFFIRMATION_PATTERNS,
  PUN_PATTERNS,
  isSnarkyQuote,
  isAffirmationQuote,
  isPunQuote,
  isLoveQuote,
  quoteToneFolder,
};
