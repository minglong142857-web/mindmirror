import { describe, expect, it } from 'vitest';
import { scoreContextEvidence, selectContextEvidence } from '../../core/context-budget';

const row = (id: string, extra: object = {}) => ({ id, summary: `summary ${id}`, sensitivity: 'low', ...extra });

describe('context budget core', () => {
  it('prioritizes counter evidence and uncertain items', () => {
    const counter = scoreContextEvidence(row('counter', { polarity: 'counter', itemConfidence: 0.5 }));
    const support = scoreContextEvidence(row('support', { polarity: 'support', itemConfidence: 0.95 }));
    expect(counter).toBeGreaterThan(support);
  });

  it('respects max entries and max chars while reporting dropped evidence', () => {
    const rows = [row('a'), row('b'), row('c')];
    const result = selectContextEvidence(rows, { maxEntries: 2, maxChars: 500 });
    expect(result.selected.length).toBeLessThanOrEqual(2);
    expect(result.selected.length + result.dropped.length).toBe(3);
  });

  it('prioritizes high-provenance canonical rules over lower-provenance canonical rules', () => {
    const consolidated = scoreContextEvidence(row('consolidated', { canonical: true, evidenceCount: 10, itemConfidence: 0.9, polarity: 'support' }));
    const narrow = scoreContextEvidence(row('narrow', { canonical: true, evidenceCount: 2, itemConfidence: 0.6, polarity: 'support' }));
    expect(consolidated).toBeGreaterThan(narrow);
  });

  it('never gives high-sensitivity evidence a positive score', () => {
    expect(scoreContextEvidence(row('private', { sensitivity: 'high', polarity: 'counter' }))).toBe(0);
  });
});
