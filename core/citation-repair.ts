function editDistance(a: string, b: string): number {
  const previous = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i += 1) {
    let diagonal = previous[0];
    previous[0] = i;
    for (let j = 1; j <= b.length; j += 1) {
      const above = previous[j];
      previous[j] = Math.min(previous[j] + 1, previous[j - 1] + 1, diagonal + (a[i - 1] === b[j - 1] ? 0 : 1));
      diagonal = above;
    }
  }
  return previous[b.length];
}

/**
 * Repair near-exact opaque item-id citations. Long generated ids are easy for an
 * LLM to miscopy by one character even when it selected the right rule. Repair
 * only a unique closest id within one edit; never invent a citation when the
 * output is absent or ambiguous.
 */
export function repairUniqueNearExactCitationIds(citedIds: string[], validItemIds: string[]): { ids: string[]; repaired: Array<{ from: string; to: string }> } {
  const valid = new Set(validItemIds);
  const repaired: Array<{ from: string; to: string }> = [];
  const ids = citedIds.map((citedId) => {
    if (valid.has(citedId)) return citedId;
    const matches = validItemIds.map((validId) => ({ validId, distance: editDistance(citedId, validId) })).sort((a, b) => a.distance - b.distance);
    const best = matches[0];
    if (!best || best.distance > 1 || matches[1]?.distance === best.distance) return citedId;
    repaired.push({ from: citedId, to: best.validId });
    return best.validId;
  });
  return { ids, repaired };
}
