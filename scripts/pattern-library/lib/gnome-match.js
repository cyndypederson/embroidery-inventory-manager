/** Gnome patterns: holiday → seasonal folders; otherwise Fantasy & Gothic. */
function gnomeBlob({ basename, canonicalRelPath, displayName }) {
  return `${basename || ''}\n${canonicalRelPath || ''}\n${displayName || ''}`.replace(/_/g, ' ');
}

function isGnomePattern(fields) {
  return /gnome/i.test(gnomeBlob(fields));
}

/**
 * @returns {string|null} Embroidery top-level category, or null if not a gnome pattern.
 */
function gnomeTargetTopFolder(fields) {
  if (!isGnomePattern(fields)) return null;
  const b = gnomeBlob(fields).toLowerCase();

  if (/easter|st\.?\s*patrick|patricks|shamrock|leprechaun/.test(b)) return 'Spring & Summer';
  if (/patriotic|independence(\s*day)?|fourth of july|4th of july|memorial day/.test(b)) {
    return '4th of July';
  }
  if (
    /christmas|xmas|santa|chirstmas|noel|snowman|snowflake|winter\s*gnome|gnome\s*ornament|holiday\s*gnome|three\s*gnomes\s*holiday|retro\s*gnome.*christ|christ.*gnome/.test(
      b
    )
  ) {
    return 'Winter & Christmas';
  }
  if (
    /halloween|autumn|fall\s*gnome|spooky|gnome.*ghost|ghost.*gnome|pumpkin|woodland\s*gnome|autumn\s*gnome|party\s*gnome.*halloween/.test(
      b
    )
  ) {
    return 'Fall & Halloween';
  }
  if (/valentine/.test(b)) return 'Love';

  return 'Fantasy & Gothic';
}

module.exports = { isGnomePattern, gnomeTargetTopFolder, gnomeBlob };
