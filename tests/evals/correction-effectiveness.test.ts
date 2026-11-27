import { describe, expect, it } from 'vitest';
import { measureCorrection, summarizeCorrectionEffectiveness } from '../../core/correction-effectiveness';

describe('correction effectiveness core', () => {
  it('detects adopted, overcorrected and persisted corrections', () => {
    expect(measureCorrection({ beforeConfidence: 0.4, afterCorrectionConfidence: 0.7, laterConfidence: 0.65, expectedDirection: 'increase' })).toMatchObject({ adopted: true, overcorrected: false, persisted: true });
    expect(measureCorrection({ beforeConfidence: 0.7, afterCorrectionConfidence: 0.9, expectedDirection: 'decrease' })).toMatchObject({ adopted: false, overcorrected: true });
  });

  it('aggregates rates without inventing persistence when later measurements are absent', () => {
    const report = summarizeCorrectionEffectiveness([
      { beforeConfidence: 0.4, afterCorrectionConfidence: 0.7, laterConfidence: 0.6, expectedDirection: 'increase' },
      { beforeConfidence: 0.8, afterCorrectionConfidence: 0.5, expectedDirection: 'decrease' },
    ]);
    expect(report.adoptionRate).toBe(1);
    expect(report.persistenceRate).toBe(1);
    expect(report.overcorrectionRate).toBe(0);
  });
});
