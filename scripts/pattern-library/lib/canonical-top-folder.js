const { EMBROIDERY_CATEGORY_FOLDERS } = require('./embroidery-layout');
const { isSnarkyQuote, isAffirmationQuote } = require('./quote-tone');
const { isPatrioticPattern } = require('./patriotic-match');
const { isMediaCharacterPattern } = require('./media-character-match');
const { bookLiteraryTarget } = require('./book-literary-match');

const VALID_TOPS = new Set([...EMBROIDERY_CATEGORY_FOLDERS, 'Animals', 'Jewelry']);

const WHOLESHOP_SEGMENT_MAP = {
  ALPHABET: 'Letters',
  ANIMALS: 'Animals',
  'ANIMALS EMBROIDERY': 'Animals',
  AUTUMN: 'Fall & Halloween',
  'AUTUMN HALLOWEEN': 'Fall & Halloween',
  'AUTUMN HALLOWEEN EMBROIDERY': 'Fall & Halloween',
  CELESTIAL: 'Celestial',
  CHRISTMAS: 'Winter & Christmas',
  'CHRISTMAS EMBROIDERY': 'Winter & Christmas',
  'CHRISTIAN EMBROIDERY': 'Winter & Christmas',
  CLOTHING: 'Cottage Core',
  'CLOTHING EMBROIDERY': 'Cottage Core',
  'KIDS DESIGNS': 'Baby & Kids',
  'KIDS EMBROIDERY': 'Baby & Kids',
  FLORALS: 'Florals and Plants',
  'FLORAL EMBROIDERY': 'Florals and Plants',
  FOOD: 'Food',
  'FOOD EMBROIDERY': 'Food',
  'KITCHEN EMBROIDERY': 'Food',
  GOTHIC: 'Fantasy & Gothic',
  'GOTHIC EMBROIDERY': 'Fantasy & Gothic',
  HOLIDAYS: 'Winter & Christmas',
  JEWELRY: 'Jewelry',
  'JEWELRY EMBROIDERY': 'Jewelry',
  LOVE: 'Love',
  'LOVE EMBROIDERY': 'Love',
  'QUOTE&WORDS': 'Books',
  'QUOTE & WORDS': 'Books',
  SNARKY: 'Snarky',
  'COFFEE AND TEA': 'Florals and Plants',
  'PRINT&STITCH': 'Outlines',
  'SEAMLESS PATTERNS': 'Cottage Core',
  'MATERNITY EMBROIDERY': 'Baby & Kids',
  'BOTANICAL EMBROIDERY': 'Florals and Plants',
  'GEOMETRIC EMBROIDERY': 'Celestial',
  'MINI EMBROIDERY': 'Cottage Core',
  'MODERN EMBROIDERY': 'Retro',
  'SUMMER BEACH': 'Spring & Summer',
  SUMMER: 'Spring & Summer',
  EASTER: 'Spring & Summer',
  'EASTER EMBROIDERY': 'Spring & Summer',
  'MUSHROOMS YEAR': 'Fall & Halloween',
  'WREATH COLLECTION': 'Winter & Christmas',
  'ALPHABET BUNDLE': 'Letters',
  'PUNS QUOTES': 'Books',
  'QUOTES AND SAYINGS': 'Books',
  'CRUDE HUMOR': 'Snarky',
  KIDS: 'Baby & Kids',
  MANDALAS: 'Celestial',
  SASHIKO: 'Bohemian & Folk',
  'LOCKET COLLECTION': 'Jewelry',
  'POSTAGE STAMPS': 'Vintage',
  'STAINED GLASS': 'Celestial',
  'STAINED GLASS STYLE': 'Celestial',
  'SEASONS': 'Spring & Summer',
  'LANDSCAPES, ARCHITECTURE': 'Adventure & Travel',
  'ANIMALS, BIRDS, CRITTERS': 'Animals',
  BIRDS: 'Animals',
  FLOWERS: 'Florals and Plants',
  FLORAL: 'Florals and Plants',
  PLANTS: 'Florals and Plants',
  FRUITS: 'Food',
  'MEDITERRANEN LEMONS': 'Food',
  'LOVE, HEARTS': 'Love',
  'SMALL DESIGN COLLECTIONS': 'Cottage Core',
  'MISCELLANEOUS DESIGNS': 'Cottage Core',
  'CALENDAR MONTHS': 'Letters',
  'FAITH PATTERNS': 'Winter & Christmas',
  'HALLOWEEN FALL': 'Fall & Halloween',
  'LIFE MOMENTS': 'Love',
  'FLOWER PATTERNS': 'Florals and Plants',
  'ELEGANT PATTERNS': 'Jewelry',
  'BOOK LOVER': 'Books',
  'MYSTICAL PATTERNS': 'Fantasy & Gothic',
  'MINDFUL PATTERNS': 'Cottage Core',
  'GREENERY PATTERNS': 'Florals and Plants',
  'SUMMER PATTERNS': 'Spring & Summer',
  'FOOD PATTERNS': 'Food',
  'EASTER SPRING': 'Spring & Summer',
  'LOVE PATTERNS': 'Love',
};

/** Zip bundle folder names under _Unprocessed/drive-download-* bundles. */
const DRIVE_DOWNLOAD_FOLDER_MAP = {
  'AUTUMN-HALLOWEEN PATTERNS': 'Fall & Halloween',
  'CHRISTMAS PATTERNS': 'Winter & Christmas',
  'FLORAL PATTERNS': 'Florals and Plants',
  'ANIMAL PATTERNS': 'Animals',
  'INSECT PATTERNS': 'Animals',
  'OCEAN LIFE PATTERNS': 'Animals',
  'CELEBRATIONS-MILESTONES PATTERNS': 'Love',
  'VALENTINE LETTERS 2': 'Letters',
  'CHRISTMAS LETTERS 2 PATTERNS': 'Letters',
  'WREATH PATTERNS': 'Winter & Christmas',
  'ZODIAC PATTERNS': 'Celestial',
  'SATIN STITCH EMBROIDERY': 'Books',
};

function normalizeKey(seg) {
  return String(seg || '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, ' ');
}

/** Classify from a human-readable title (shop folder names, OTHERS filenames). */
function titleHintTopFolder(text) {
  const t = String(text || '').toLowerCase();
  if (!t) return null;
  if (/mushroom|toadstool|pumpkin|halloween|witch|autumn|spider|\bbats?\b|skull|ghost|rat and pumpkin/.test(t)) {
    return 'Fall & Halloween';
  }
  if (/christmas|xmas|santa|snowman|snowflake|menorah|chanukah|hanukkah|holly|wreath|winter cabin|elf|reindeer|ginger/.test(t)) {
    return 'Winter & Christmas';
  }
  if (/fish|turtle|dolphin|whale|jellyfish|ocean|sea /.test(t)) return 'Animals';
  if (/landscape|mountain|travel|adventure|farmhouse/.test(t)) return 'Adventure & Travel';
  if (/flower|floral|lavender|peony|peonies|hollyhock|cherry blossom|eucalyptus|olive|botanical|plant|carrot harvest/.test(t)) {
    return 'Florals and Plants';
  }
  if (/banana|grape|orange|lemon|food|kitchen|picnic/.test(t)) return 'Food';
  if (/heart|love|valentine|beatles|woman|lady|dress/.test(t)) return 'Love';
  if (isSnarkyQuote(t)) return 'Snarky';
  if (isPatrioticPattern(t)) return '4th of July';
  if (isMediaCharacterPattern(t)) return 'Characters';
  const bookHit = bookLiteraryTarget(t);
  if (bookHit) return 'Books';
  if (isAffirmationQuote(t)) return 'Love';
  if (/st patrick|shamrock|leprechaun/.test(t)) return 'Spring & Summer';
  if (/patriotic|4th of july|memorial/.test(t)) return '4th of July';
  if (/mandala/.test(t)) return 'Celestial';
  if (/fairy|magic forest|mystical/.test(t)) return 'Fantasy & Gothic';
  if (/surf|camper|van|motorbike|armchair/.test(t)) return 'Adventure & Travel';
  if (/angel|little angel/.test(t)) return 'Winter & Christmas';
  if (/wizard|gothic|fantasy|witch cross/.test(t)) return 'Fantasy & Gothic';
  if (/letter|alphabet|monogram/.test(t)) return 'Letters';
  if (/bear|cat |dog |bird|bunny|fox|animal|penguin|dove|raccoon|lion|turkey|swan|goose|elephant|hedgehog|duck|capybara|butterfl|police|sailing/.test(t)) {
    return 'Animals';
  }
  /** Occasion text in filename; visual theme (floral, animal, …) wins via rules above. Never Books via _download. */
  if (/birthday|\bbday\b|happy birthday/.test(t)) return 'Love';
  if (/guide|bonus|instruction|wizard.?curio|stitch guide|moda_vation|001-500|embroidery bonus|files\.pdf|svg|print.?file|color.?palette/.test(t)) {
    return 'Books';
  }
  if (/music|beatles|song/.test(t)) return 'Music';
  if (/zodiac|celestial|moon|star/.test(t)) return 'Celestial';
  if (/spring|summer|flip flop|beach|umbrella|rain boot/.test(t)) return 'Spring & Summer';
  if (/barbie|character|disco|retro/.test(t)) return 'Retro';
  if (/independence day|patriotic ribbon/.test(t)) return '4th of July';
  if (/bakery|backery|martini|pineapple|strawberry|honey|berry|bow(?![a-z])|bows/.test(t)) return 'Food';
  if (/breast cancer|awareness ribbon/.test(t)) return 'Love';
  if (/garden|hydrangea/.test(t)) return 'Florals and Plants';
  if (/sewing machine|vintage sewing/.test(t)) return 'Cottage Core';
  if (/rainbow|tooth/.test(t)) return 'Baby & Kids';
  if (/spiderweb|sweater weather|sweaterweather|spider web/.test(t)) return 'Fall & Halloween';
  if (/pdf copy|set download|_download|new patterns|sas \d+/.test(t) && !/birthday|\bbday\b/.test(t)) {
    return 'Books';
  }
  if (/license|sign_up|tutorial|herbology|sprouts|patterns-berry/.test(t)) return 'Books';
  if (/rainbow pattern/.test(t)) return 'Celestial';
  return null;
}

function canonTopFolder(canonicalRelPath) {
  if (!canonicalRelPath) return null;
  const c = String(canonicalRelPath).replace(/\\/g, '/');
  const emb = c.match(/from-embroidery-folder\/([^/]+)/);
  if (emb && VALID_TOPS.has(emb[1]) && emb[1] !== 'Unsorted') return emb[1];
  if (/\/Jewelry\//i.test(c) || /JEWELRY EMBROIDERY/i.test(c)) return 'Jewelry';

  const lower = c.toLowerCase();
  for (const [marker, folder] of Object.entries(WHOLESHOP_SEGMENT_MAP)) {
    if (lower.includes(marker.toLowerCase())) return folder;
  }

  const extracted = c.match(/extracted\/([^/]+)/i);
  if (extracted) {
    const seg = extracted[1];
    const key = normalizeKey(seg.replace(/\.pdf$/i, ''));
    if (WHOLESHOP_SEGMENT_MAP[key]) return WHOLESHOP_SEGMENT_MAP[key];
    const segLower = seg.toLowerCase();
    for (const [marker, folder] of Object.entries(WHOLESHOP_SEGMENT_MAP)) {
      if (segLower.includes(marker.toLowerCase())) return folder;
    }
    if (/\.pdf$/i.test(seg)) {
      const fromSeg = titleHintTopFolder(seg.replace(/\.pdf$/i, ''));
      if (fromSeg) return fromSeg;
    }
  }

  const othersDeep = c.match(/extracted\/OTHERS\/([^/]+)\/([^/]+)/i);
  if (othersDeep) {
    const fromSub = titleHintTopFolder(othersDeep[1]);
    if (fromSub) return fromSub;
    const fromFile = titleHintTopFolder(othersDeep[2].replace(/\.pdf$/i, ''));
    if (fromFile) return fromFile;
  }

  const othersInner = c.match(/extracted\/OTHERS\/([^/]+)/i);
  if (othersInner) {
    const inner = othersInner[1].replace(/\.pdf$/i, '').toLowerCase();
    for (const [marker, folder] of Object.entries(WHOLESHOP_SEGMENT_MAP)) {
      if (inner.includes(marker.toLowerCase())) return folder;
    }
    if (/heart|love|valentine/i.test(inner)) return 'Love';
    if (/christmas|xmas|santa|snow|holly|wreath|angel|elf|pumpkin|halloween|autumn|mushroom/i.test(inner)) {
      return /halloween|pumpkin|autumn|mushroom/i.test(inner) ? 'Fall & Halloween' : 'Winter & Christmas';
    }
    if (/flower|floral|peony|rose|botanical|leaf|plant/i.test(inner)) return 'Florals and Plants';
    if (/bear|bird|cat|dog|fish|animal|bunny|fox|whale|dolphin|butterfly/i.test(inner)) return 'Animals';
  }

  const driveDl = c.match(/drive-download[^/]+\/([^/]+)\//i);
  if (driveDl) {
    const folderName = driveDl[1];
    const key = normalizeKey(folderName);
    if (DRIVE_DOWNLOAD_FOLDER_MAP[key]) return DRIVE_DOWNLOAD_FOLDER_MAP[key];
    const fromTitle = titleHintTopFolder(folderName.replace(/^\d+[\s._-]*/, ''));
    if (fromTitle) return fromTitle;
  }

  const fromPathTitle = titleHintTopFolder(c.replace(/\\/g, '/').split('/').pop());
  if (fromPathTitle) return fromPathTitle;

  return null;
}

module.exports = {
  canonTopFolder,
  titleHintTopFolder,
  VALID_TOPS,
  WHOLESHOP_SEGMENT_MAP,
  DRIVE_DOWNLOAD_FOLDER_MAP,
};
