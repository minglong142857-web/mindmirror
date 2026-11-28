import { describe, expect, it } from 'vitest';
import { estimateTextCost, extractTokenUsage } from '../../core/cost';

describe('cost accounting core', () => {
  it('extracts token usage and estimates simple text cost', () => {
    const usage = extractTokenUsage({ input_tokens: 1000, output_tokens: 500 });
    expect(usage.totalTokens).toBe(1500);
    expect(estimateTextCost(usage, { inputUsdPerMillion: 0.5, outputUsdPerMillion: 2.5, cnyPerUsd: 7 }).cny).toBeCloseTo(0.01225);
  });
});
