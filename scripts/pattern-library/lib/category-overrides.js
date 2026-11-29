const fs = require('fs');
const path = require('path');

/**
 * Load _catalog/CATEGORY-OVERRIDES.csv
 * Columns: match, target_rel_dir, note
 * match: basename or relative path fragment (case-insensitive substring on rel path)
 */
function loadCategoryOverrides(root) {
  const csvPath = path.join(root, '_catalog', 'CATEGORY-OVERRIDES.csv');
  const map = [];
  if (!fs.existsSync(csvPath)) return map;

  const lines = fs.readFileSync(csvPath, 'utf8').trim().split('\n');
  if (lines.length < 2) return map;

  for (let i = 1; i < lines.length; i += 1) {
    const line = lines[i].trim();
    if (!line || line.startsWith('#')) continue;
    const cols = parseCsvLine(line);
    const match = (cols[0] || '').trim();
    const targetDir = (cols[1] || '').trim().replace(/\\/g, '/');
    const note = (cols[2] || '').trim();
    if (!match || !targetDir) continue;
    map.push({ match: match.toLowerCase(), targetDir, note });
  }
  map.sort((a, b) => b.match.length - a.match.length);
  return map;
}

function parseCsvLine(line) {
  const out = [];
  let cur = '';
  let inQ = false;
  for (let i = 0; i < line.length; i += 1) {
    const c = line[i];
    if (inQ) {
      if (c === '"' && line[i + 1] === '"') {
        cur += '"';
        i += 1;
      } else if (c === '"') inQ = false;
      else cur += c;
    } else if (c === '"') inQ = true;
    else if (c === ',') {
      out.push(cur);
      cur = '';
    } else cur += c;
  }
  out.push(cur);
  return out;
}

function matchOverride(overrides, relPath, basename) {
  const relLow = relPath.replace(/\\/g, '/').toLowerCase();
  const baseLow = basename.toLowerCase();
  for (const row of overrides) {
    if (relLow.includes(row.match) || baseLow.includes(row.match)) {
      return row;
    }
  }
  return null;
}

module.exports = { loadCategoryOverrides, matchOverride };
