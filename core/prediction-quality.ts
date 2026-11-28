import { riskCoverageCurve, type RiskCoveragePoint } from './risk-coverage';
export type PredictionProvenance = 'real' | 'seed' | 'mock' | 'synthetic' | string;

export interface PredictionObservation {
  id?: string;
  predictedChoice: string;
  actualChoice: string;
  confidence: number;
  provenance?: PredictionProvenance;
  evidenceIds?: string[];
  corrected?: boolean;
}

export interface CalibrationBin {
  index: number;
  lower: number;
  upper: number;
  count: number;
  meanConfidence: number | null;
  accuracy: number | null;
  gap: number | null;
}

export interface PredictionQualityMetrics {
  count: number;
  accuracy: number | null;
  meanConfidence: number | null;
  brierScore: number | null;
  expectedCalibrationError: number | null;
  correctionRate: number | null;
  evidenceCoverage: number | null;
  meanEvidenceCount: number | null;
  calibrationBins: CalibrationBin[];
  riskCoverage: RiskCoveragePoint[];
}

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));
const average = (values: number[]) => values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
const round = (value: number | null) => value === null ? null : Number(value.toFixed(6));

export function normalizeObservation(row: PredictionObservation): Required<Pick<PredictionObservation, 'confidence' | 'provenance' | 'evidenceIds' | 'corrected'>> & PredictionObservation {
  return {
    ...row,
    confidence: clamp01(row.confidence),
    provenance: row.provenance ?? 'unknown',
    evidenceIds: row.evidenceIds ?? [],
    corrected: row.corrected ?? false,
  };
}

export function calibrationBins(rows: PredictionObservation[], binCount = 5): CalibrationBin[] {
  if (!Number.isInteger(binCount) || binCount < 1) throw new Error('binCount must be a positive integer.');
  const normalized = rows.map(normalizeObservation);
  return Array.from({ length: binCount }, (_, index) => {
    const lower = index / binCount;
    const upper = (index + 1) / binCount;
    const members = normalized.filter((row) => row.confidence >= lower && (row.confidence < upper || (index === binCount - 1 && row.confidence <= upper)));
    const correct = members.map((row) => Number(row.predictedChoice === row.actualChoice));
    const confidence = members.map((row) => row.confidence);
    const meanConfidence = average(confidence);
    const accuracy = average(correct);
    return {
      index,
      lower: round(lower) ?? lower,
      upper: round(upper) ?? upper,
      count: members.length,
      meanConfidence: round(meanConfidence),
      accuracy: round(accuracy),
      gap: meanConfidence === null || accuracy === null ? null : round(accuracy - meanConfidence),
    };
  });
}

export function expectedCalibrationError(rows: PredictionObservation[], binCount = 5): number | null {
  if (!rows.length) return null;
  const bins = calibrationBins(rows, binCount).filter((bin) => bin.count > 0 && bin.meanConfidence !== null && bin.accuracy !== null);
  const total = rows.length;
  return round(bins.reduce((sum, bin) => sum + (bin.count / total) * Math.abs((bin.accuracy ?? 0) - (bin.meanConfidence ?? 0)), 0));
}

export function brierScore(rows: PredictionObservation[]): number | null {
  if (!rows.length) return null;
  return round(average(rows.map(normalizeObservation).map((row) => {
    const correct = Number(row.predictedChoice === row.actualChoice);
    return (row.confidence - correct) ** 2;
  })));
}

export function summarizePredictionQuality(rows: PredictionObservation[], binCount = 5): PredictionQualityMetrics {
  const normalized = rows.map(normalizeObservation);
  const correct = normalized.map((row) => Number(row.predictedChoice === row.actualChoice));
  const confidence = normalized.map((row) => row.confidence);
  const evidenceCounts = normalized.map((row) => row.evidenceIds?.length ?? 0);
  return {
    count: normalized.length,
    accuracy: round(average(correct)),
    meanConfidence: round(average(confidence)),
    brierScore: brierScore(normalized),
    expectedCalibrationError: expectedCalibrationError(normalized, binCount),
    correctionRate: round(average(normalized.map((row) => Number(row.corrected)))),
    evidenceCoverage: round(average(evidenceCounts.map((count) => Number(count > 0)))),
    meanEvidenceCount: round(average(evidenceCounts)),
    calibrationBins: calibrationBins(normalized, binCount),
    riskCoverage: riskCoverageCurve(normalized.map((row) => ({ confidence: row.confidence, correct: row.predictedChoice === row.actualChoice }))),
  };
}

export function summarizeByProvenance(rows: PredictionObservation[], binCount = 5): Record<string, PredictionQualityMetrics> {
  const groups = new Map<string, PredictionObservation[]>();
  for (const row of rows.map(normalizeObservation)) {
    const key = row.provenance ?? 'unknown';
    groups.set(key, [...(groups.get(key) ?? []), row]);
  }
  return Object.fromEntries(Array.from(groups.entries()).sort(([a], [b]) => a.localeCompare(b)).map(([key, group]) => [key, summarizePredictionQuality(group, binCount)]));
}
