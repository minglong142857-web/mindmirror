import { describe, expect, it } from 'vitest';
import { brierScore, calibrationBins, expectedCalibrationError, summarizeByProvenance, summarizePredictionQuality } from '../../core/prediction-quality';

describe('prediction quality evaluation core', () => {
  const rows = [
    { predictedChoice: 'A', actualChoice: 'A', confidence: 0.9, provenance: 'real', evidenceIds: ['e1'] },
    { predictedChoice: 'A', actualChoice: 'B', confidence: 0.9, provenance: 'real', corrected: true },
    { predictedChoice: 'B', actualChoice: 'B', confidence: 0.2, provenance: 'mock', evidenceIds: ['e2', 'e3'] },
  ];

  it('computes accuracy, confidence, Brier score, correction and evidence coverage', () => {
    const report = summarizePredictionQuality(rows, 5);
    expect(report.count).toBe(3);
    expect(report.accuracy).toBeCloseTo(2 / 3);
    expect(report.meanConfidence).toBeCloseTo(2 / 3);
    expect(report.brierScore).toBeCloseTo(((0.9 - 1) ** 2 + (0.9 - 0) ** 2 + (0.2 - 1) ** 2) / 3);
    expect(report.correctionRate).toBeCloseTo(1 / 3);
    expect(report.evidenceCoverage).toBeCloseTo(2 / 3);
    expect(report.riskCoverage.length).toBeGreaterThan(0);
  });

  it('creates bounded calibration bins without inventing empty-bin values', () => {
    const bins = calibrationBins(rows, 5);
    expect(bins).toHaveLength(5);
    expect(bins.reduce((sum, bin) => sum + bin.count, 0)).toBe(3);
    expect(bins.filter((bin) => bin.count === 0).every((bin) => bin.accuracy === null && bin.meanConfidence === null)).toBe(true);
    expect(expectedCalibrationError(rows, 5)).toBeGreaterThanOrEqual(0);
  });

  it('separates real, mock and seed provenance instead of mixing them', () => {
    const grouped = summarizeByProvenance(rows);
    expect(grouped.real.count).toBe(2);
    expect(grouped.mock.count).toBe(1);
    expect(grouped.real.correctionRate).toBe(0.5);
  });

  it('returns null metrics for empty datasets', () => {
    const report = summarizePredictionQuality([]);
    expect(report.accuracy).toBeNull();
    expect(report.brierScore).toBeNull();
    expect(report.expectedCalibrationError).toBeNull();
  });

  it('matches direct Brier score calculation', () => {
    expect(brierScore([{ predictedChoice: 'A', actualChoice: 'A', confidence: 1 }])).toBe(0);
    expect(brierScore([{ predictedChoice: 'A', actualChoice: 'B', confidence: 1 }])).toBe(1);
  });
});
