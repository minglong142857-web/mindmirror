import { describe, expect, it } from 'vitest';
import { evaluatePrediction } from '../../src/lib/domain/decisions';

describe('prediction evaluation', () => {
  it('scores choice, reason overlap and absolute calibration error', () => {
    expect(evaluatePrediction(
      { choice: 'a', reason: 'save time and reduce risk', confidence: 0.8 },
      { choice: 'a', reason: 'save time' },
    )).toEqual({ choiceCorrect: true, reasonScore: 0.666667, calibrationError: 0.2 });
  });

  it('scores a wrong choice and empty reasons without division errors', () => {
    expect(evaluatePrediction(
      { choice: 'a', reason: '', confidence: 0.2 },
      { choice: 'b', reason: '' },
    )).toEqual({ choiceCorrect: false, reasonScore: 0, calibrationError: 0.2 });
  });

  it('compares Chinese reason words instead of requiring an exact sentence match', () => {
    expect(evaluatePrediction(
      { choice: 'a', reason: '因为效率选择方案', confidence: 0.5 },
      { choice: 'a', reason: '主要考虑效率和方案执行' },
    ).reasonScore).toBeGreaterThan(0);
  });

  it('keeps reason similarity within zero and one when a token repeats', () => {
    const result = evaluatePrediction(
      { choice: 'a', reason: 'risk risk', confidence: 0.5 },
      { choice: 'a', reason: 'risk' },
    );
    expect(result.reasonScore).toBe(1);
    expect(result.reasonScore).toBeGreaterThanOrEqual(0);
    expect(result.reasonScore).toBeLessThanOrEqual(1);
  });
});
