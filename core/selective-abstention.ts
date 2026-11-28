export interface AbstentionInput {
  evidenceBasisCount: number;
  citedItemCount: number;
  confidence: number;
  minConfidence?: number;
}

export function decideAbstention(input: AbstentionInput) {
  const reasons: string[] = [];
  if (input.citedItemCount === 0) reasons.push('no-valid-cognitive-item-citation');
  if (input.evidenceBasisCount === 0) reasons.push('no-linked-evidence-basis');
  if (input.confidence < (input.minConfidence ?? 0.55)) reasons.push('confidence-below-threshold');
  return { abstain: reasons.length > 0, reasons };
}
