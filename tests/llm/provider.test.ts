import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { runWithValidationRetry } from '../../src/lib/llm';
import { MockProvider } from '../../src/lib/llm/providers/mock';
import { purposeSchemas } from '../../src/lib/llm/schemas';
import { MODEL_PURPOSES } from '../../src/lib/llm/types';

describe('model provider boundary', () => {
  it('defines a structured response schema for every supported purpose', () => {
    expect(Object.keys(purposeSchemas).sort()).toEqual([...MODEL_PURPOSES].sort());
    for (const schema of Object.values(purposeSchemas)) expect(schema.safeParse({}).success).toBe(false);
  });

  it('rejects malformed structured output and retries once', async () => {
    const schema = z.object({ answer: z.string() });
    const run = vi.fn().mockResolvedValueOnce({ answer: 1 }).mockResolvedValueOnce({ answer: 'valid' });
    await expect(runWithValidationRetry(run, schema)).resolves.toEqual({ answer: 'valid' });
    expect(run).toHaveBeenCalledTimes(2);
  });

  it('fails closed when the retry is still malformed', async () => {
    const schema = z.object({ answer: z.string() });
    const run = vi.fn().mockResolvedValue({ answer: 1 });
    await expect(runWithValidationRetry(run, schema)).rejects.toThrow();
    expect(run).toHaveBeenCalledTimes(2);
  });

  it('propagates provider failures unchanged without retrying', async () => {
    const schema = z.object({ answer: z.string() });
    const networkError = new Error('upstream unavailable');
    const run = vi.fn().mockRejectedValue(networkError);
    await expect(runWithValidationRetry(run, schema)).rejects.toBe(networkError);
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('labels deterministic restrained mock results explicitly', async () => {
    const provider = new MockProvider();
    const result = await provider.run('extraction', { text: 'I sometimes prefer a plan' }, z.object({ hypotheses: z.array(z.object({ claim: z.string(), confidence: z.number() })) }));
    expect(provider.label).toMatch(/mock/i);
    expect(result.hypotheses).toHaveLength(0);
  });
});
