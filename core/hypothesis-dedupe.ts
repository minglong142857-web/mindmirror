export interface HypothesisText {
  id?: string;
  title?: string;
  statement?: string;
  description?: string;
}

const STOPWORDS = new Set(['the', 'a', 'an', 'and', 'or', 'to', 'of', 'in', 'is', 'are', 'when', 'that', 'this', 'they', 'their', 'person', 'speaker', 'reports', 'tends', 'mainly']);

function wordTokens(text: string): string[] {
  return text.toLowerCase().match(/[a-z0-9]{3,}/g)?.filter((token) => !STOPWORDS.has(token)) ?? [];
}

function cjkBigrams(text: string): string[] {
  const compact = text.replace(/[^\p{Script=Han}]/gu, '');
  if (compact.length < 2) return compact ? [compact] : [];
  return Array.from({ length: compact.length - 1 }, (_, index) => compact.slice(index, index + 2));
}

export function textFeatures(text: string): Set<string> {
  return new Set([...wordTokens(text), ...cjkBigrams(text)]);
}

export function jaccardSimilarity(a: Set<string>, b: Set<string>): number {
  if (!a.size && !b.size) return 1;
  if (!a.size || !b.size) return 0;
  let intersection = 0;
  for (const item of a) if (b.has(item)) intersection += 1;
  return intersection / (a.size + b.size - intersection);
}

export function hypothesisSimilarity(candidate: HypothesisText, existing: HypothesisText): number {
  const candidateTitle = textFeatures(candidate.title ?? '');
  const existingTitle = textFeatures(existing.title ?? '');
  const candidateStatement = textFeatures(candidate.statement ?? candidate.description ?? '');
  const existingStatement = textFeatures(existing.statement ?? existing.description ?? '');
  const titleScore = jaccardSimilarity(candidateTitle, existingTitle);
  const statementScore = jaccardSimilarity(candidateStatement, existingStatement);
  return Number((0.35 * titleScore + 0.65 * statementScore).toFixed(6));
}

export function findDuplicateHypothesis<T extends HypothesisText>(candidate: HypothesisText, existing: T[], threshold = 0.82): { item: T; similarity: number } | null {
  let best: { item: T; similarity: number } | null = null;
  for (const item of existing) {
    const similarity = hypothesisSimilarity(candidate, item);
    if (similarity >= threshold && (!best || similarity > best.similarity)) best = { item, similarity };
  }
  return best;
}
