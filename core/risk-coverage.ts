export interface ConfidenceOutcome {
  confidence: number;
  correct: boolean;
}

export interface RiskCoveragePoint {
  coverage: number;
  count: number;
  accuracy: number | null;
  errorRate: number | null;
}

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));
const round = (value: number) => Number(value.toFixed(6));

export function riskCoverageCurve(rows: ConfidenceOutcome[], coverages: number[] = [1, 0.9, 0.8, 0.7, 0.6, 0.5]): RiskCoveragePoint[] {
  const ranked = [...rows].sort((a, b) => clamp01(b.confidence) - clamp01(a.confidence));
  return coverages.map((rawCoverage) => {
    const coverage = clamp01(rawCoverage);
    const count = coverage === 0 ? 0 : Math.max(1, Math.ceil(ranked.length * coverage));
    const selected = ranked.slice(0, Math.min(count, ranked.length));
    if (!selected.length) return { coverage, count: 0, accuracy: null, errorRate: null };
    const accuracy = selected.reduce((sum, row) => sum + Number(row.correct), 0) / selected.length;
    return { coverage, count: selected.length, accuracy: round(accuracy), errorRate: round(1 - accuracy) };
  });
}
