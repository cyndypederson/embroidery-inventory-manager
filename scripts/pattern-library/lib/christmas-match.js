/** Christmas / Xmas detection for filenames and canonical shop paths. */
const CANON_XMAS =
  /winter & christmas|winter and christmas|\/christmas\/|christmas embroidery|12 days of christmas|CHRISTMAS\//i;

const CHRISTMAS_STEM =
  /christmas|xmas|noel|nativity|santa|advent|gothmas|d4xmas|12_days|twelve_days|calling_bird|sugarplum|nutcracker|mistletoe|snowman|poinsettia|gingerbread|merry|hohoho|ho.?ho|drummers|pipers|lords|geese|swans|partridge|golden.ring|maiden|turtle.dove|french.hen|snow.angel|xmas-|xmas_|_xmas|d\d+xmas|winter_christmas|christmas_|_christmas|december_holly|santa_|_santa|reindeer|stocking|sleigh|snowflake|santa.mailbox|xmas.cabin|xmas.car|xmas.mantel|xmas.living|navidad|elf(?![a-z])/i;

function isChristmasOrXmas({ basename, canonicalRelPath }) {
  const stem = String(basename || '').replace(/\.pdf$/i, '');
  const hay = stem.replace(/[_\-.]+/g, ' ');
  if (CHRISTMAS_STEM.test(hay) || CHRISTMAS_STEM.test(basename)) return true;
  const canon = String(canonicalRelPath || '').replace(/\\/g, '/');
  if (canon && CANON_XMAS.test(canon)) return true;
  if (canon && CHRISTMAS_STEM.test(canon.replace(/[_\-.]+/g, ' '))) return true;
  return false;
}

module.exports = { isChristmasOrXmas, CHRISTMAS_STEM, CANON_XMAS };
