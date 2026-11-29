const fs = require('fs');
const path = require('path');
const { getRoot } = require('./paths');
const { WHOLE_SHOP_FOLDER, isWholeShopBasename } = require('./wholeshop');
const { isLinkOnlyBasename } = require('./paths');

const SKIP_NAMES = new Set(['.DS_Store']);
const PATTERN_EXT = new Set(['.pdf', '.png', '.jpg', '.jpeg']);

function walkDir(rootDir, relBase, onFile) {
  let entries;
  try {
    entries = fs.readdirSync(rootDir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    if (SKIP_NAMES.has(entry.name) || entry.name.startsWith('._')) continue;
    const rel = relBase ? path.join(relBase, entry.name) : entry.name;
    const full = path.join(rootDir, entry.name);
    if (entry.isDirectory()) {
      walkDir(full, rel, onFile);
    } else if (entry.isFile()) {
      onFile(full, rel, entry.name);
    }
  }
}

/**
 * Pattern files under Whole shop/Wholeshop and Whole shop/Downloads only.
 */
function walkWholeShopPatternFiles(root = getRoot()) {
  const results = [];
  const base = path.join(root, WHOLE_SHOP_FOLDER);

  const push = (full, rel, basename) => {
    const ext = path.extname(basename).toLowerCase();
    if (!PATTERN_EXT.has(ext)) return;
    if (isLinkOnlyBasename(basename) || isWholeShopBasename(basename)) return;
    let stat;
    try {
      stat = fs.statSync(full);
    } catch {
      return;
    }
    results.push({
      fullPath: full,
      relPath: rel,
      basename,
      size: stat.size,
      mtimeMs: stat.mtimeMs,
    });
  };

  const wholeshop = path.join(base, 'Wholeshop');
  if (fs.existsSync(wholeshop)) {
    walkDir(wholeshop, path.join(WHOLE_SHOP_FOLDER, 'Wholeshop'), (full, rel, basename) => {
      push(full, rel, basename);
    });
  }

  const downloads = path.join(base, 'Downloads');
  if (fs.existsSync(downloads)) {
    walkDir(downloads, path.join(WHOLE_SHOP_FOLDER, 'Downloads'), (full, rel, basename) => {
      push(full, rel, basename);
    });
  }

  return results;
}

function listWholeShopRootLinkPdfs(root = getRoot()) {
  const dir = path.join(root, WHOLE_SHOP_FOLDER);
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((e) => e.isFile() && /\.pdf$/i.test(e.name))
    .map((e) => {
      const full = path.join(dir, e.name);
      const stat = fs.statSync(full);
      return {
        basename: e.name,
        relPath: path.join(WHOLE_SHOP_FOLDER, e.name),
        fullPath: full,
        size: stat.size,
        isLink: isWholeShopBasename(e.name) || isLinkOnlyBasename(e.name),
      };
    });
}

function shopSlugFromRelPath(relPath) {
  const parts = relPath.split(path.sep);
  if (parts[0] === 'Whole shop' && parts[1] === 'Downloads' && parts[2]) return parts[2];
  if (parts[0] === 'Whole shop' && parts[1] === 'Wholeshop') return 'Wholeshop';
  return '';
}

module.exports = {
  walkWholeShopPatternFiles,
  listWholeShopRootLinkPdfs,
  shopSlugFromRelPath,
  PATTERN_EXT,
};
