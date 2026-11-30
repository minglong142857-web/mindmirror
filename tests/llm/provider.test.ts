import { afterEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { runWithValidationRetry } from '../../src/lib/llm';
import { runStructured } from '../../src/lib/services/shared';
import { MockProvider } from '../../src/lib/llm/providers/mock';
import { purposeSchemas } from '../../src/lib/llm/schemas';
import { buildPurposePrompt } from '../../src/lib/llm/prompts';
import { MODEL_PURPOSES, ModelOutputValidationError } from '../../src/lib/llm/types';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('model provider boundary', () => {
  it('defines a structured response schema for every supported purpose', () => {
    expect(Object.keys(purposeSchemas).sort()).toEqual([...MODEL_PURPOSES].sort());
    for (const schema of Object.values(purposeSchemas)) expect(schema.safeParse({}).success).toBe(false);
  });

  it('orders decision reasoning before the final choice in rule-first output contracts', () => {
    const prompt = buildPurposePrompt('decision_prediction_rule_first', { scenario: { title: 't', prompt: 'p', options: ['a', 'b'] }, context: '' });
    expect(prompt.indexOf('\"applicableRule\"')).toBeGreaterThanOrEqual(0);
    expect(prompt.indexOf('\"predictedReason\"')).toBeLessThan(prompt.indexOf('\"predictedChoice\"'));
  });

  it('mirrors the tightened exception-activation gate in the rule-first decision prompt', () => {
    const prompt = buildPurposePrompt('decision_prediction_rule_first', { scenario: { title: 't', prompt: 'p', options: ['a', 'b'] }, context: '' });
    expect(prompt).toContain('affirmatively present in the scenario');
    expect(prompt).toContain('REQUIRED PRESENT');
    expect(prompt).toContain('REQUIRED ABSENT');
    expect(prompt).toContain('silence satisfies neither');
    expect(prompt).toContain('Never activate an exception from memory or evidence alone');
    expect(prompt).not.toContain('directly grounded in the scenario');
  });

  it('requires condition-level presence decomposition in consolidation output contracts', () => {
    const prompt = buildPurposePrompt('consolidation', { newEvidence: { text: 'example' }, items: [] });
    expect(prompt).toContain('triggerConditions');
    expect(prompt).toContain('requiredState');
    expect(prompt).toContain('present"|"absent');
    expect(prompt).toContain('Never convert a non-activation boundary into an activation condition');
    expect(prompt).toContain('durable/current rule must become the primary rule');
    expect(prompt).toContain('Same-action fallback behavior is not an exception');
  });

  it('rejects same-polarity exceptions that merely restate the primary action', () => {
    const base = {
      canonicalItemId: '', ruleKey: 'test-rule', statement: 'statement', primaryTrigger: 'trigger', primaryAction: 'use a careful review', primaryPolarity: 'positive', boundary: '', confidence: 0.7, evidence: [], mergedItemIds: [], supersededItemIds: [],
    };
    const duplicate = { ...base, exceptions: [{ trigger: 'extra condition', action: 'use careful review before rollout', polarity: 'positive', triggerConditions: [] }] };
    const distinct = { ...base, exceptions: [{ trigger: 'extra condition', action: 'use a broad rehearsal', polarity: 'positive', triggerConditions: [] }] };
    expect(purposeSchemas.consolidation.safeParse({ rules: [duplicate], notes: '' }).success).toBe(false);
    expect(purposeSchemas.consolidation.safeParse({ rules: [distinct], notes: '' }).success).toBe(true);
  });

  it('rejects malformed structured output and retries once', async () => {
    const schema = z.object({ answer: z.string() });
    const run = vi.fn().mockResolvedValueOnce({ answer: 1 }).mockResolvedValueOnce({ answer: 'valid' });
    await expect(runWithValidationRetry(run, schema)).resolves.toEqual({ answer: 'valid' });
    expect(run).toHaveBeenCalledTimes(2);
  });


  it('retries provider-reported malformed JSON as output validation failure', async () => {
    const schema = z.object({ answer: z.string() });
    const run = vi.fn().mockRejectedValueOnce(new ModelOutputValidationError()).mockResolvedValueOnce({ answer: 'valid' });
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

describe('OpenAI-compatible provider', () => {
  it('posts an explicit completion-token budget and parses streamed JSON content', async () => {
    vi.stubEnv('OPENAI_API_KEY', 'test-key');
    vi.stubEnv('OPENAI_MODEL', 'test-model');
    vi.stubEnv('MINDMIRROR_PROVIDER_MAX_COMPLETION_TOKENS', '16384');
    vi.stubEnv('MINDMIRROR_PROVIDER_THINKING_BUDGET', '8192');
    const chunks = [
      { choices: [{ delta: { content: '{"answer":"ok"}' } }] },
      { choices: [{ delta: {}, finish_reason: 'stop' }], usage: { prompt_tokens: 10, completion_tokens: 4, total_tokens: 14 } },
    ];
    const sse = `${chunks.map((chunk) => `data: ${JSON.stringify(chunk)}`).join('\n\n')}\n\ndata: [DONE]\n\n`;
    const fetchMock = vi.fn().mockResolvedValue(new Response(sse, { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const { OpenAICompatibleProvider } = await import('../../src/lib/llm/providers/openai-compatible');
    const provider = new OpenAICompatibleProvider();
    await expect(provider.run('evaluation', {}, z.object({ answer: z.string() }))).resolves.toEqual({ answer: 'ok' });
    const [, init] = fetchMock.mock.calls[0] as [string, { body: string }];
    expect(JSON.parse(init.body)).toMatchObject({ model: 'test-model', stream: true, max_completion_tokens: 16384, thinking_budget: 8192, response_format: { type: 'json_object' } });
    expect(provider.getTelemetry()).toMatchObject({ calls: 1, inputTokens: 10, outputTokens: 4, totalTokens: 14 });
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
