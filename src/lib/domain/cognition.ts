export const CONFIDENCE_INITIAL = {
  explicit: 0.45,
  behavior: 0.5,
  inferred: 0.25,
  corrected: 0.55,
} as const;

export type EvidencePolarity = 'support' | 'counter' | 'context' | 'denial';
export type CognitionStatus = 'hypothesis' | 'supported' | 'confirmed' | 'disputed' | 'rejected';

export function updateConfidence(
  current: number,
  polarity: EvidencePolarity,
  distinctContext = false,
): { confidence: number; status: CognitionStatus } {
  if (polarity === 'denial') return { confidence: 0, status: 'rejected' };
  if (polarity === 'context') return { confidence: clamp(current), status: 'hypothesis' };
  if (polarity === 'counter') return { confidence: rounded(clamp(current) - 0.15), status: 'disputed' };
  const confidence = rounded(clamp(current) + (distinctContext ? 0.1 : 0.05));
  return { confidence, status: distinctContext ? 'confirmed' : 'supported' };
}

function clamp(value: number): number {
  return Math.min(1, Math.max(0, Number.isFinite(value) ? value : 0));
}

function rounded(value: number): number {
  return clamp(Number(value.toFixed(2)));
}
