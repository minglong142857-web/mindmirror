export interface BudgetedEvidence {
  id: string;
  summary: string;
  sensitivity: string;
  itemId?: string;
  polarity?: string;
  relevant?: boolean;
  itemConfidence?: number;
  canonical?: boolean;
  evidenceCount?: number;
  updatedAt?: string | Date;
}

export interface ContextBudgetResult<T extends BudgetedEvidence> {
  selected: T[];
  dropped: T[];
  estimatedChars: number;
  scores: Array<{ id: string; score: number }>;
}

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));
const round = (value: number) => Number(value.toFixed(6));

export function scoreContextEvidence(row: BudgetedEvidence, now = new Date()): number {
  if (row.relevant === false || row.sensitivity === 'high') return 0;
  const polarityWeight = row.polarity === 'counter' ? 1.2 : row.polarity === 'support' ? 1 : row.polarity === 'context' ? 0.75 : 0.9;
  const sensitivityWeight = row.sensitivity === 'medium' ? 0.85 : 1;
  const canonicalWeight = row.canonical === true ? 1.5 : 1;
  const evidenceWeight = row.canonical === true ? 1 + Math.min(1, Math.max(0, row.evidenceCount ?? 1) / 8) : 1;
  const confidence = row.itemConfidence === undefined ? 0.5 : clamp01(row.itemConfidence);
  const uncertaintyWeight = 0.65 + 0.35 * (1 - Math.abs(2 * confidence - 1));
  const timestamp = row.updatedAt ? new Date(row.updatedAt).getTime() : null;
  const ageDays = timestamp && Number.isFinite(timestamp) ? Math.max(0, now.getTime() - timestamp) / 86_400_000 : 30;
  const recencyWeight = 1 / (1 + ageDays / 45);
  return round(canonicalWeight * evidenceWeight * polarityWeight * sensitivityWeight * uncertaintyWeight * (0.5 + 0.5 * recencyWeight));
}

export function estimateEvidenceChars(row: BudgetedEvidence): number {
  return row.summary.length + row.id.length + (row.itemId?.length ?? 0) + 80;
}

export function selectContextEvidence<T extends BudgetedEvidence>(rows: T[], options: { maxEntries?: number; maxChars?: number; now?: Date } = {}): ContextBudgetResult<T> {
  const maxEntries = Math.max(0, options.maxEntries ?? 20);
  const maxChars = Math.max(0, options.maxChars ?? 6000);
  const now = options.now ?? new Date();
  const ranked = rows.map((row) => ({ row, score: scoreContextEvidence(row, now) })).sort((a, b) => b.score - a.score);
  const selected: T[] = [];
  const dropped: T[] = [];
  let estimatedChars = 0;
  for (const entry of ranked) {
    const chars = estimateEvidenceChars(entry.row);
    if (entry.score > 0 && selected.length < maxEntries && estimatedChars + chars <= maxChars) {
      selected.push(entry.row);
      estimatedChars += chars;
    } else {
      dropped.push(entry.row);
    }
  }
  return { selected, dropped, estimatedChars, scores: ranked.map(({ row, score }) => ({ id: row.id, score })) };
}
