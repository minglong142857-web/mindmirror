export function compareDrafts(draft: string, finalText: string) {
  const left = Array.from(draft);
  const right = Array.from(finalText);
  if (!left.length && !right.length) return { editDistance: 0, similarity: 1 };
  let previous = Array.from({ length: right.length + 1 }, (_, index) => index);
  for (let i = 1; i <= left.length; i += 1) {
    const current = [i];
    for (let j = 1; j <= right.length; j += 1) {
      current[j] = Math.min(
        current[j - 1] + 1,
        previous[j] + 1,
        previous[j - 1] + Number(left[i - 1] !== right[j - 1]),
      );
    }
    previous = current;
  }
  const normalized = previous[right.length] / Math.max(left.length, right.length);
  return { editDistance: normalized, similarity: 1 - normalized };
}
