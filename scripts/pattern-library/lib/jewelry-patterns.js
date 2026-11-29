/**
 * Heuristics for wearable / jewelry embroidery PDFs (pendants, earrings, keychains, etc.)
 */
const JEWELRY_NAME =
  /jewelry|jewellery|jewlry|pendant|earring|keychain|brooch|necklace|hairclip|hair_clip|hair-clip|hairclip|hair.?clip|barret|barrette|cufflink|bracelet|choker|locket|anklet|wearable|embroidered.?pendant|embroidered_necklace|hair_clip_guide|fruit_necklace|bejeweled|embroidery-keychain|\bring\b|\brings\b|\d+mm(-\d+mm)*|ovaldesigns/i;

const JEWELRY_EXCLUDE =
  /t_shirt_pocket|pocket_pattern|pearl_earring|girl_with_a_pearl|pin_a_colada|pink|spin|pine|ping|opinion|pinwheel|rolling.?pin/i;

function canonicalIsJewelry(canonicalRel) {
  if (!canonicalRel) return false;
  const norm = String(canonicalRel).replace(/\\/g, '/');
  return norm.includes('/Jewelry/') || norm.includes('JEWELRY EMBROIDERY');
}

function basenameIsJewelry(basename) {
  if (!basename || JEWELRY_EXCLUDE.test(basename)) return false;
  return JEWELRY_NAME.test(basename);
}

function isJewelryPattern({ basename, canonicalRelPath, manifestMeta }) {
  const canon =
    canonicalRelPath ||
    (manifestMeta && (manifestMeta.relPath || manifestMeta.finalPath)) ||
    '';
  if (canonicalIsJewelry(canon)) return true;
  return basenameIsJewelry(basename);
}

module.exports = {
  isJewelryPattern,
  canonicalIsJewelry,
  basenameIsJewelry,
};
