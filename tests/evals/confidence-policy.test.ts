import { describe, expect, it } from 'vitest';
import { capConfidence, maxConfidenceForEvidenceCount } from '../../core/confidence-policy';

describe('confidence policy', () => {
  it('caps thin evidence below stable-personality confidence', () => {
    expect(maxConfidenceForEvidenceCount(1)).toBe(0.65);
    expect(maxConfidenceForEvidenceCount(2)).toBe(0.75);
    expect(capConfidence(0.95, 2)).toBe(0.75);
  });
});

it('caps positive hypothesis status by evidence count', async () => {
  const { capStatusForEvidenceCount } = await import('../../core/confidence-policy');
  expect(capStatusForEvidenceCount('confirmed', 2)).toBe('supported');
  expect(capStatusForEvidenceCount('confirmed', 1)).toBe('hypothesis');
  expect(capStatusForEvidenceCount('supported', 1)).toBe('hypothesis');
  expect(capStatusForEvidenceCount('rejected', 1)).toBe('rejected');
});
