const fs = require('fs');
const path = require('path');
const { ETSY_PURCHASES_ROOT, EMBROIDERY_LIBRARY_ROOT } = require('./paths');
const { loadManifest } = require('./manifest');

/**
 * Copy canonicalRelPath / displayName from etsy purchases manifest when SHA matches.
 * Falls back to Embroidery/_catalog/etsy-manifest-archive.json if etsy folder is gone.
 */
function mergeEtsyCanonicalInto(manifest, etsyRoot = ETSY_PURCHASES_ROOT) {
  const livePath = path.join(etsyRoot, '_catalog', 'manifest.json');
  const archivePath = path.join(EMBROIDERY_LIBRARY_ROOT, '_catalog', 'etsy-manifest-archive.json');
  let etsy;
  if (fs.existsSync(livePath)) {
    etsy = loadManifest(etsyRoot);
  } else if (fs.existsSync(archivePath)) {
    etsy = JSON.parse(fs.readFileSync(archivePath, 'utf8'));
  } else {
    return { merged: 0 };
  }
  let merged = 0;
  for (const [sha, meta] of Object.entries(manifest.files || {})) {
    const src = etsy.files?.[sha];
    if (!src) continue;
    if (src.canonicalRelPath && !meta.canonicalRelPath) {
      meta.canonicalRelPath = src.canonicalRelPath;
      merged += 1;
    }
    if (src.displayName && !meta.displayName) {
      meta.displayName = src.displayName;
    }
    if (src.category && (!meta.category || meta.category === 'scanned')) {
      meta.category = src.category;
    }
  }
  return { merged };
}

module.exports = { mergeEtsyCanonicalInto };
