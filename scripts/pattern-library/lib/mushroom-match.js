function isMushroomPattern({ basename, canonicalRelPath, displayName }) {
  const blob = `${basename}\n${canonicalRelPath || ''}\n${displayName || ''}`;
  return /mushroom/i.test(blob);
}

module.exports = { isMushroomPattern };
