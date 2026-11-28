import { describe, expect, it } from 'vitest';
import { decideAbstention } from '../../core/selective-abstention';

describe('selective abstention core', () => {
  it('abstains without valid citations or evidence even when confidence is high', () => {
    expect(decideAbstention({ evidenceBasisCount: 0, citedItemCount: 0, confidence: 0.9 }).abstain).toBe(true);
  });
  it('answers when evidence, citation and confidence clear thresholds', () => {
    expect(decideAbstention({ evidenceBasisCount: 2, citedItemCount: 1, confidence: 0.7 }).abstain).toBe(false);
  });
});
