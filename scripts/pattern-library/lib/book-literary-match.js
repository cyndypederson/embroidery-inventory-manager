/**
 * Book-based patterns: quotes → Books/Quotes/, scene art → Books/
 */

const LITERARY_IP = [
  /\bnight circus\b/i,
  /\bnightcircus\b/i,
  /\bhobbit\b/i,
  /\blord of the rings\b/i,
  /\blotr\b/i,
  /\btolkien\b/i,
  /\bharry potter\b/i,
  /\bpride and prejudice\b/i,
  /\bjane austen\b/i,
  /\bbook lover\b/i,
  /\bbooklover\b/i,
  /\bbookshelf\b/i,
  /\bbook shelf\b/i,
  /\bbookworm\b/i,
  /\breading\b/i,
  /\blibrary\b/i,
  /\bclassic literature\b/i,
  /\bliterary\b/i,
  /\bwinnie the pooh\b/i,
  /\bwinne the pooh\b/i,
  /\bpooh\b/i,
  /\bbook quote\b/i,
  /\bbook_quote\b/i,
];

const QUOTE_FORWARD = [
  /\bbook quote\b/i,
  /\bliterary quote\b/i,
  /\bquote from\b/i,
  /\bquotes?\s+bundle\b/i,
  /\b\d+_quotes\b/i,
  /\b\d+ quotes\b/i,
  /_quotes\.pdf$/i,
  /\boutlander inspired\b/i,
  /\bdinna fash\b/i,
  /\banne with an e\b/i,
  /\blittle prince\b/i,
  /\b\d+ quote\b/i,
  /\bquote \d+\b/i,
  /\bquote embroidery\b/i,
  /\bemboidery\d+quote\b/i,
  /\b626quote\b/i,
  /\bsaying \d+\b/i,
  /\b\d+ word\b/i,
  /\bquote download\b/i,
];

const NOT_BOOK = [
  /\bcross stitch\b/i,
  /\bmachine embroidery\b/i,
];

function normalize(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[_\-.]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function isLiteraryQuote(text) {
  const hay = normalize(text);
  if (!hay || NOT_BOOK.some((re) => re.test(hay))) return false;
  if (QUOTE_FORWARD.some((re) => re.test(hay))) return true;
  const compact = hay.replace(/\s/g, '');
  if (/^\d+quote$/i.test(compact)) return true;
  if (/^quote\d+$/i.test(compact)) return true;
  if (/emboidery\d+quote/i.test(compact)) return true;
  if (/^saying\d+$/i.test(compact)) return true;
  if (/\bwinnie the pooh\b/i.test(hay) && /quote/i.test(hay)) return true;
  return false;
}

function isLiteraryBookArt(text) {
  const hay = normalize(text);
  if (!hay || NOT_BOOK.some((re) => re.test(hay))) return false;
  if (isLiteraryQuote(text)) return false;
  return LITERARY_IP.some((re) => re.test(hay));
}

/** Opaque numbered downloads from quote/word embroidery shops (no snark in filename). */
function isQuoteShopOpaqueBasename(basename) {
  const name = String(basename || '');
  if (/^\d+_?(download|Download)\.pdf$/i.test(name)) return true;
  if (/^\d+_\d+\.pdf$/i.test(name)) return true;
  if (/^\d+(Download|download)\.pdf$/i.test(name)) return true;
  if (/^\d+_(set|custom)_download\.pdf$/i.test(name)) return true;
  return false;
}

function bookLiteraryTarget(text, basename) {
  const base = basename || text;
  if (isQuoteShopOpaqueBasename(base)) {
    return { folder: 'Books/Quotes', reason: 'quote_shop_download' };
  }
  if (isLiteraryQuote(text)) return { folder: 'Books/Quotes', reason: 'literary_quote' };
  if (isLiteraryBookArt(text)) return { folder: 'Books', reason: 'book_art' };
  return null;
}

module.exports = {
  isLiteraryQuote,
  isLiteraryBookArt,
  isQuoteShopOpaqueBasename,
  bookLiteraryTarget,
  LITERARY_IP,
};
