/**
 * Shared bilingual (CJK + Latin) tokenizer used by episodic retrieval,
 * canonical rule matching, and option-action alignment. Produces both
 * Latin word tokens and overlapping CJK bigrams so that partial lexical
 * overlap is graded rather than binary.
 */
export function tokenizeBilingual(text: string): string[] {
  const lower = text.toLowerCase();
  const words = lower.match(/[a-z0-9_]{2,}|[一-龥]{2,4}/g) ?? [];
  const cjkChars = lower.match(/[一-龥]/g) ?? [];
  const bigrams: string[] = [];
  for (let i = 0; i < cjkChars.length - 1; i += 1) {
    bigrams.push(cjkChars[i] + cjkChars[i + 1]);
  }
  return [...words, ...bigrams];
}

export function uniqueTokens(text: string): string[] {
  return Array.from(new Set(tokenizeBilingual(text)));
}
