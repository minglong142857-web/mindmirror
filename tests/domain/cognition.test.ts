import { describe, expect, it } from 'vitest';
import { CONFIDENCE_INITIAL, updateConfidence } from '../../src/lib/domain/cognition';

describe('confidence heuristics', () => {
  it('uses transparent task-book initial values', () => {
    expect(CONFIDENCE_INITIAL).toEqual({ explicit: 0.45, behavior: 0.5, inferred: 0.25, corrected: 0.55 });
  });

  it('clamps confidence and marks repeated distinct support confirmed', () => {
    expect(updateConfidence(0.98, 'support', true)).toEqual({ confidence: 1, status: 'confirmed' });
    expect(updateConfidence(-0.2, 'support')).toEqual({ confidence: 0.05, status: 'supported' });
  });

  it('preserves context evidence and marks meaningful counter-evidence disputed', () => {
    expect(updateConfidence(0.6, 'context')).toEqual({ confidence: 0.6, status: 'hypothesis' });
    expect(updateConfidence(0.7, 'counter')).toEqual({ confidence: 0.55, status: 'disputed' });
  });

  it('treats explicit denial as rejection', () => {
    expect(updateConfidence(0.8, 'denial')).toEqual({ confidence: 0, status: 'rejected' });
  });
});
