/** Match jewelry product types in filenames or PDF text. */
const JEWELRY_TEXT =
  /necklace|keychain|key chain|earring|pendant|barrette|barret|hair clip|hairclip|hair-clip|locket|brooch|jewelry|jewellery|choker|anklet|bracelet|cufflink|wearable charm|mini embroidery|embroidered necklace|fruit necklace|signet ring|\bring\b|\brings\b/i;

const JEWELRY_TEXT_EXCLUDE =
  /earring girl|pearl earring painting|during|spring|string|bring|ring bearer|wedding ring pillow|keychain of life metaphor/i;

function textSuggestsJewelry(text) {
  if (!text || JEWELRY_TEXT_EXCLUDE.test(text)) return false;
  return JEWELRY_TEXT.test(text);
}

module.exports = { textSuggestsJewelry, JEWELRY_TEXT };
