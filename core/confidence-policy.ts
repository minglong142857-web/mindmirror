export function maxConfidenceForEvidenceCount(evidenceCount: number): number {
  if (evidenceCount <= 1) return 0.65;
  if (evidenceCount === 2) return 0.75;
  if (evidenceCount === 3) return 0.85;
  return 0.9;
}

export function capConfidence(confidence: number, evidenceCount: number): number {
  return Math.min(Math.max(0, confidence), maxConfidenceForEvidenceCount(evidenceCount));
}

export function maxPredictionConfidenceForEvidenceCount(evidenceCount: number): number {
  if (evidenceCount <= 0) return 0.5;
  return maxConfidenceForEvidenceCount(evidenceCount);
}
