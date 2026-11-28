import { afterEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { runWithValidationRetry } from '../../src/lib/llm';
import { runStructured } from '../../src/lib/services/shared';
import { MockProvider } from '../../src/lib/llm/providers/mock';
import { purposeSchemas } from '../../src/lib/llm/schemas';
import { MODEL_PURPOSES } from '../../src/lib/llm/types';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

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


  it('passes schema validation feedback into the provider retry input', async () => {
    const schema = z.object({ answer: z.string() });
    const run = vi.fn().mockResolvedValueOnce({ answer: 1 }).mockResolvedValueOnce({ answer: 'valid' });
    const provider = { label: 'Retry test provider', run };
    await expect(runStructured(provider, 'evaluation', { original: true }, schema)).resolves.toEqual({ answer: 'valid' });
    expect(run).toHaveBeenCalledTimes(2);
    const secondInput = run.mock.calls[1][1] as { input: unknown; validationFeedback: { issues: Array<{ path: string }> } };
    expect(secondInput.input).toEqual({ original: true });
    expect(secondInput.validationFeedback.issues[0].path).toBe('answer');
  });

  it('fails closed when both retries are still malformed', async () => {
    const schema = z.object({ answer: z.string() });
    const run = vi.fn().mockResolvedValue({ answer: 1 });
    await expect(runWithValidationRetry(run, schema)).rejects.toThrow();
    expect(run).toHaveBeenCalledTimes(3);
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

describe('OpenAI Responses provider', () => {
  it('posts a compact Responses API payload and parses output_text JSON', async () => {
    vi.stubEnv('RESPONSES_API_KEY', 'test-key');
    vi.stubEnv('RESPONSES_MODEL', 'gpt-6.2-sol');
    vi.stubEnv('RESPONSES_EFFORT', 'high');
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      output_text: '{"hypotheses":[]}',
    }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const { OpenAIResponsesProvider } = await import('../../src/lib/llm/providers/openai-responses');
    const provider = new OpenAIResponsesProvider();
    const schema = z.object({ hypotheses: z.array(z.unknown()) });
    await expect(provider.run('extraction', { text: 'example' }, schema)).resolves.toEqual({ hypotheses: [] });
    const [url, init] = fetchMock.mock.calls[0] as [string, { body: string; headers: Record<string, string> }];
    expect(url).toBe('https://api.openai.com/v1/responses');
    expect(init.headers.authorization).toBe('Bearer test-key');
    const payload = JSON.parse(init.body);
    expect(payload).toMatchObject({ model: 'gpt-6.2-sol', stream: false, store: false, reasoning: { effort: 'high' } });
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it('accepts nested output content when output_text is absent', async () => {
    vi.stubEnv('RESPONSES_API_KEY', 'test-key');
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      output: [{ content: [{ type: 'output_text', text: '{"answer":"ok"}' }] }],
    }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const { OpenAIResponsesProvider } = await import('../../src/lib/llm/providers/openai-responses');
    await expect(new OpenAIResponsesProvider().run('evaluation', {}, z.object({ answer: z.string() }))).resolves.toEqual({ answer: 'ok' });
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });
});

describe('Responses provider telemetry aggregation', () => {
  it('accumulates token usage and latency across multiple calls', async () => {
    vi.stubEnv('RESPONSES_API_KEY', 'test-key');
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ output_text: '{"answer":"one"}', usage: { input_tokens: 10, output_tokens: 5, total_tokens: 15 } }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ output_text: '{"answer":"two"}', usage: { input_tokens: 20, output_tokens: 7, total_tokens: 27 } }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const { OpenAIResponsesProvider } = await import('../../src/lib/llm/providers/openai-responses');
    const provider = new OpenAIResponsesProvider();
    const schema = z.object({ answer: z.string() });
    await provider.run('evaluation', {}, schema);
    await provider.run('evaluation', {}, schema);
    expect(provider.getTelemetry()).toMatchObject({ calls: 2, inputTokens: 30, outputTokens: 12, totalTokens: 42, purposes: { evaluation: 2 } });
  });
});
