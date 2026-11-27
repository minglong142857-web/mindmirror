import { describe, expect, it } from 'vitest';
import { compareDrafts } from '../../src/lib/domain/shadow';

describe('shadow draft comparison', () => {
  it('returns normalized Levenshtein distance and similarity', () => {
    expect(compareDrafts('kitten', 'sitting')).toEqual({ editDistance: 3 / 7, similarity: 4 / 7 });
  });

  it('handles identical and empty strings', () => {
    expect(compareDrafts('', '')).toEqual({ editDistance: 0, similarity: 1 });
    expect(compareDrafts('', 'text')).toEqual({ editDistance: 1, similarity: 0 });
  });
});
