export interface BinaryConfidenceOutcome {
  confidence: number;
  correct: boolean;
}

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));
const round = (value: number) => Number(value.toFixed(6));

export function meanSignedCalibrationError(rows: BinaryConfidenceOutcome[]): number | null {
  if (!rows.length) return null;
  return round(rows.reduce((sum, row) => sum + clamp01(row.confidence) - Number(row.correct), 0) / rows.length);
}

export function shrinkTowardHalf(confidence: number, shrinkage: number): number {
  const clampedShrinkage = clamp01(shrinkage);
  return round(0.5 + (clamp01(confidence) - 0.5) * (1 - clampedShrinkage));
}

export function calibrateConfidence(rawConfidence: number, history: BinaryConfidenceOutcome[], minSamples = 5) {
  const raw = clamp01(rawConfidence);
  if (history.length < minSamples) return { confidence: raw, shrinkage: 0, meanSignedError: null, reason: 'insufficient-history' as const };
  const meanSignedError = meanSignedCalibrationError(history) ?? 0;
  const shrinkage = Math.min(0.5, Math.max(0, meanSignedError));
  return { confidence: shrinkTowardHalf(raw, shrinkage), shrinkage: round(shrinkage), meanSignedError, reason: shrinkage > 0 ? 'shrunk-for-overconfidence' as const : 'no-overconfidence-shrinkage' as const };
}
