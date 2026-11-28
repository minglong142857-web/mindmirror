import { describe, expect, it } from 'vitest';
import { riskCoverageCurve } from '../../core/risk-coverage';

describe('risk coverage core', () => {
  it('orders confident predictions first and reports selective accuracy', () => {
    const curve = riskCoverageCurve([
      { confidence: 0.9, correct: true },
      { confidence: 0.8, correct: true },
      { confidence: 0.4, correct: false },
      { confidence: 0.3, correct: false },
    ], [1, 0.5]);
    expect(curve.find((row) => row.coverage === 1)?.accuracy).toBe(0.5);
    expect(curve.find((row) => row.coverage === 0.5)?.accuracy).toBe(1);
  });
});
