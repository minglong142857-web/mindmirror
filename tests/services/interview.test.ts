import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '../../src/lib/db/prisma';
import { submitInterview } from '../../src/lib/services/interview';
import { ModelOutputValidationError, type ModelProvider, type ModelPurpose } from '../../src/lib/llm/types';

describe('interview persistence workflow', () => {
  let userId: string;
  let receivedContext = '';
  const provider: ModelProvider = {
    label: 'Integration test provider',
    async run<T>(purpose: ModelPurpose, input: unknown): Promise<T> {
      if (purpose === 'extraction') return { hypotheses: [{ claim: 'Prefers a written plan', category: 'decision_style', scope: 'work', confidence: 0.4, evidenceQuote: 'I prefer a written plan.', polarity: 'support' }] } as T;
      if (purpose === 'probe_design') { receivedContext = JSON.stringify(input); return { bestProbe: 'What recent choice illustrates this?', why: 'A concrete example distinguishes context.', targetItemIds: [], expectedSignal: 'Repeatability' } as T; }
      throw new Error('Unexpected provider purpose');
    },
  };

  beforeAll(async () => {
    userId = (await prisma.user.create({ data: { email: `interview-${Date.now()}@example.invalid`, name: 'Interview Test' } })).id;
  });
  afterAll(async () => { if (userId) await prisma.user.delete({ where: { id: userId } }); });

  it('saves source evidence and one evidence-linked candidate with at most one probe', async () => {
    const result = await submitInterview(userId, 'I prefer a written plan.', { sensitivity: 'low' }, { provider });
    expect(result.hypothesis).toBeTruthy();
    expect(result.hypothesis).toMatchObject({ title: 'Prefers a written plan', confidence: 0.4, status: 'hypothesis' });
    expect(result.bestProbe).toBe('What recent choice illustrates this?');
    expect(await prisma.message.count({ where: { userId, role: 'user' } })).toBe(1);
    expect(await prisma.evidence.count({ where: { userId } })).toBe(1);
    expect(await prisma.cognitiveItemEvidence.count({ where: { userId, cognitiveItemId: result.hypothesis!.id } })).toBe(1);
  });

  it('keeps high-sensitivity evidence out of provider input by default', async () => {
    await submitInterview(userId, 'Sensitive detail that should not leave storage.', { sensitivity: 'high' }, { provider });
    expect(receivedContext).not.toContain('Sensitive detail that should not leave storage.');
  });

  it('stores high-sensitivity text locally without calling any provider or inferring a candidate by default', async () => {
    const calls: unknown[] = [];
    const spy: ModelProvider = {
      label: 'Provider spy',
      async run<T>(_purpose: ModelPurpose, input: unknown) { calls.push(input); return {} as T; },
    };
    const messageCount = await prisma.message.count({ where: { userId } });
    const itemCount = await prisma.cognitiveItem.count({ where: { userId } });
    const result = await submitInterview(userId, 'HIGH_SENSITIVITY_PRIVATE_TEXT', { sensitivity: 'high' }, { provider: spy });
    expect(calls).toHaveLength(0);
    expect(JSON.stringify(calls)).not.toContain('HIGH_SENSITIVITY_PRIVATE_TEXT');
    expect(result).toMatchObject({ localOnly: true, hypothesis: null, bestProbe: null });
    expect(await prisma.message.count({ where: { userId } })).toBe(messageCount + 1);
    expect(await prisma.cognitiveItem.count({ where: { userId } })).toBe(itemCount);
    await expect(prisma.evidence.findFirst({ where: { userId, quote: 'HIGH_SENSITIVITY_PRIVATE_TEXT', sensitivity: 'high' } })).resolves.toBeTruthy();
  });

  it('allows inference from high-sensitivity text only after explicit third-party processing opt-in', async () => {
    const result = await submitInterview(userId, 'Explicitly opted-in sensitive example.', { sensitivity: 'high', allowThirdPartyProcessing: true }, { provider });
    expect(result.localOnly).toBe(false);
    expect(result.hypothesis).toMatchObject({ title: 'Prefers a written plan' });
  });

  it('omits expired prior evidence from extraction and probe contexts', async () => {
    await prisma.evidence.create({ data: { userId, quote: 'EXPIRED_INTERVIEW_CONTEXT', sourceType: 'test', sensitivity: 'low', expiresAt: new Date(Date.now() - 1000) } });
    const contexts: unknown[] = [];
    const spy: ModelProvider = {
      label: 'Context spy',
      async run<T>(_purpose: ModelPurpose, input: unknown) {
        contexts.push(input);
        if (contexts.length === 1) return { hypotheses: [] } as T;
        return { bestProbe: 'What example?', why: 'Check a pattern.', targetItemIds: [], expectedSignal: 'Repeatability' } as T;
      },
    };
    await submitInterview(userId, 'A current low sensitivity observation.', {}, { provider: spy });
    expect(JSON.stringify(contexts)).not.toContain('EXPIRED_INTERVIEW_CONTEXT');
  });

  it('retries invalid model output once and persists no derived cognition after the second failure', async () => {
    let attempts = 0;
    const invalidProvider: ModelProvider = {
      label: 'Invalid output provider',
      async run<T>() { attempts += 1; return { hypotheses: [{ claim: 'Invalid', category: 'style', scope: 'work', confidence: 2, evidenceQuote: 'x', polarity: 'support' }] } as T; },
    };
    const before = await prisma.conversation.count({ where: { userId } });
    await expect(submitInterview(userId, 'This should not be stored after invalid model output.', {}, { provider: invalidProvider })).rejects.toBeInstanceOf(ModelOutputValidationError);
    expect(attempts).toBe(2);
    expect(await prisma.conversation.count({ where: { userId } })).toBe(before);
  });

  it('propagates provider failures without treating them as invalid structured output', async () => {
    let attempts = 0;
    const providerError = new Error('Provider unavailable.');
    const failingProvider: ModelProvider = {
      label: 'Failing provider',
      async run() { attempts += 1; throw providerError; },
    };
    await expect(submitInterview(userId, 'This request must not be persisted.', {}, { provider: failingProvider })).rejects.toBe(providerError);
    expect(attempts).toBe(1);
  });
});
