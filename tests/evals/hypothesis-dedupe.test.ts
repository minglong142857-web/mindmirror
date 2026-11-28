import { describe, expect, it } from 'vitest';
import { findDuplicateHypothesis, hypothesisSimilarity } from '../../core/hypothesis-dedupe';

describe('hypothesis dedupe core', () => {
  it('detects near-identical hypothesis statements conservatively', () => {
    const candidate = { title: 'Writes unknowns first', statement: 'The speaker writes down knowns and unknowns when work is unfamiliar or uncertain.' };
    const existing = [{ id: 'item-1', title: 'Writes unknowns first', statement: 'The speaker writes down knowns and unknowns when work is unfamiliar or highly uncertain.' }];
    expect(hypothesisSimilarity(candidate, existing[0])).toBeGreaterThan(0.7);
    expect(findDuplicateHypothesis(candidate, existing, 0.7)?.item.id).toBe('item-1');
  });

  it('does not merge clearly different hypotheses', () => {
    const candidate = { title: 'Acts immediately in familiar incidents', statement: 'The speaker acts immediately in familiar operational incidents.' };
    const existing = [{ id: 'item-1', title: 'Writes unknowns first', statement: 'The speaker writes down unknowns in unfamiliar research work.' }];
    expect(findDuplicateHypothesis(candidate, existing)).toBeNull();
  });
});
