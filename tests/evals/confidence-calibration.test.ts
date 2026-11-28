import { describe, expect, it } from 'vitest';
import { calibrateConfidence, meanSignedCalibrationError, shrinkTowardHalf } from '../../core/confidence-calibration';

describe('confidence calibration core', () => {
  it('computes signed overconfidence and shrinks toward one half', () => {
    const rows = Array.from({ length: 5 }, () => ({ confidence: 0.9, correct: false }));
    expect(meanSignedCalibrationError(rows)).toBeCloseTo(0.9);
    expect(shrinkTowardHalf(0.9, 0.5)).toBe(0.7);
    expect(calibrateConfidence(0.9, rows).confidence).toBeLessThan(0.9);
  });

  it('does not calibrate with insufficient history', () => {
    expect(calibrateConfidence(0.9, []).confidence).toBe(0.9);
  });
});
