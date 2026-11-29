const fs = require('fs');
const path = require('path');

const DEFAULT_SKIP_TOP = new Set(['_catalog']);

/**
 * Walk all PDFs under library root (for scan, dedupe, resort).
 * @param {string} rootDir
 * @param {{ skipTop?: Set<string> }} options
 */
function walkAllPdfs(rootDir, options = {}) {
  const skipTop = options.skipTop || DEFAULT_SKIP_TOP;
  const results = [];

  function walk(current, relBase = '') {
    let entries;
    try {
      entries = fs.readdirSync(current, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (entry.name.startsWith('.') || entry.name === '.DS_Store') continue;
      const rel = relBase ? path.join(relBase, entry.name) : entry.name;
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) {
        const top = rel.split(path.sep)[0];
        if (skipTop.has(top)) continue;
        walk(full, rel);
      } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.pdf')) {
        if (entry.name.startsWith('._')) continue;
        if (rel.includes('__MACOSX')) continue;
        const stat = fs.statSync(full);
        results.push({
          fullPath: full,
          relPath: rel.replace(/\\/g, '/'),
          basename: entry.name,
          size: stat.size,
          mtimeMs: stat.mtimeMs,
        });
      }
    }
  }

  walk(rootDir);
  return results;
}

module.exports = { walkAllPdfs, DEFAULT_SKIP_TOP };
