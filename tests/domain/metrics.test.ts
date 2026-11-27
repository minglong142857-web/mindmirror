import { describe, expect, it } from 'vitest';
import { aggregateMetrics } from '../../src/lib/domain/metrics';

describe('metric aggregation', () => {
  it('uses observed outcomes as denominators and leaves empty metrics null', () => {
    expect(aggregateMetrics({
      evaluations: [
        { choiceCorrect: true, reasonScore: 0.6, calibrationError: 0.1 },
        { choiceCorrect: false, reasonScore: 0.4, calibrationError: 0.3 },
      ],
      correctionCount: 1,
      evaluatedCount: 2,
    })).toEqual({ choiceAccuracy: 0.5, reasonScore: 0.5, calibrationError: 0.2, correctionRate: 0.5, scopeMistakeRate: null, evaluationCount: 2, correctionDenominator: 2 });
  });

  it('does not invent values when there are no observations', () => {
    expect(aggregateMetrics({ evaluations: [], correctionCount: 0, evaluatedCount: 0 })).toEqual({ choiceAccuracy: null, reasonScore: null, calibrationError: null, correctionRate: null, scopeMistakeRate: null, evaluationCount: 0, correctionDenominator: 0 });
  });
});
