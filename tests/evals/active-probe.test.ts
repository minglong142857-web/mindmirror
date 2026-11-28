import { describe, expect, it } from 'vitest';
import { chooseProbe, hypothesisUncertainty, scoreProbeCandidate } from '../../core/active-probe';

describe('active probe core', () => {
  it('is highest for uncertain hypotheses and lower for confident ones', () => {
    expect(hypothesisUncertainty(0.5)).toBe(1);
    expect(hypothesisUncertainty(0.9)).toBeLessThan(hypothesisUncertainty(0.6));
  });

  it('prefers high-information low-cost probes and penalizes repetition', () => {
    const hypotheses = [{ id: 'h1', confidence: 0.5, evidenceCount: 1, lastProbedAt: new Date().toISOString() }];
    const probe = { question: 'What matters most here?', targetItemIds: ['h1'], cost: 0.1, sensitivity: 'low' as const };
    const repeated = scoreProbeCandidate({ hypotheses, probe, now: new Date() });
    const fresh = scoreProbeCandidate({ hypotheses: [{ ...hypotheses[0], lastProbedAt: null }], probe, now: new Date() });
    expect(fresh.score).toBeGreaterThan(repeated.score);
  });

  it('abstains when every probe is too costly or sensitive', () => {
    const result = chooseProbe({ hypotheses: [{ id: 'h1', confidence: 0.9, evidenceCount: 10 }], candidates: [{ question: 'Sensitive?', targetItemIds: ['h1'], cost: 0.9, sensitivity: 'high' }] });
    expect(result.decision).toBe('abstain');
  });

  it('selects the highest scoring probe', () => {
    const result = chooseProbe({ hypotheses: [{ id: 'h1', confidence: 0.5, evidenceCount: 0 }], candidates: [
      { question: 'weak', targetItemIds: ['h1'], cost: 0.7, sensitivity: 'low' },
      { question: 'strong', targetItemIds: ['h1'], cost: 0.1, sensitivity: 'low' },
    ] });
    expect(result.decision).toBe('probe');
    expect(result.best?.probe.question).toBe('strong');
  });
});
