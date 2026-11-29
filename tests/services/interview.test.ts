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
      if (purpose === 'hypothesis_update') return { updates: [] } as T;
      if (purpose === 'consolidation') return { rules: [], notes: '' } as T;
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
        if (_purpose === 'extraction') return { hypotheses: [] } as T;
        if (_purpose === 'hypothesis_update') return { updates: [] } as T;
        if (_purpose === 'consolidation') return { rules: [], notes: '' } as T;
        return { bestProbe: 'What example?', why: 'Check a pattern.', targetItemIds: [], expectedSignal: 'Repeatability' } as T;
      },
    };
    await submitInterview(userId, 'A current low sensitivity observation.', {}, { provider: spy });
    expect(JSON.stringify(contexts)).not.toContain('EXPIRED_INTERVIEW_CONTEXT');
  });

  it('applies hypothesis updates with evidence links and explicit denial corrections', async () => {
    const item = await prisma.cognitiveItem.create({ data: { userId, title: 'Always avoids direct execution', description: 'Existing hypothesis', category: 'test', status: 'supported', confidence: 0.7 } });
    const updatingProvider: ModelProvider = {
      label: 'Updating provider',
      async run<T>(purpose: ModelPurpose): Promise<T> {
        if (purpose === 'extraction') return { hypotheses: [] } as T;
        if (purpose === 'hypothesis_update') return { updates: [{ itemId: item.id, status: 'rejected', confidence: 0.1, explanation: 'The user explicitly denied this scope.' }] } as T;
        if (purpose === 'consolidation') return { rules: [], notes: '' } as T;
        return { bestProbe: 'What boundary applies?', why: 'Clarify scope.', targetItemIds: [item.id], expectedSignal: 'Scope boundary' } as T;
      },
    };
    await submitInterview(userId, 'No, that is not generally true.', {}, { provider: updatingProvider });
    await expect(prisma.cognitiveItem.findUniqueOrThrow({ where: { id: item.id } })).resolves.toMatchObject({ status: 'rejected', confidence: 0.1 });
    await expect(prisma.cognitiveItemEvidence.findFirst({ where: { cognitiveItemId: item.id, polarity: 'counter' } })).resolves.toBeTruthy();
    await expect(prisma.userCorrection.findFirst({ where: { cognitiveItemId: item.id, correctionType: 'explicit_denial' } })).resolves.toBeTruthy();
  });

  it('retries invalid model output twice and persists no derived cognition after the third failure', async () => {
    let attempts = 0;
    const invalidProvider: ModelProvider = {
      label: 'Invalid output provider',
      async run<T>() { attempts += 1; return { hypotheses: [{ claim: 'Invalid', category: 'style', scope: 'work', confidence: 2, evidenceQuote: 'x', polarity: 'support' }] } as T; },
    };
    const before = await prisma.conversation.count({ where: { userId } });
    await expect(submitInterview(userId, 'This should not be stored after invalid model output.', {}, { provider: invalidProvider })).rejects.toBeInstanceOf(ModelOutputValidationError);
    expect(attempts).toBe(3);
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

  it('honors the consolidation ablation switch without changing extraction or evidence persistence', async () => {
    const owner = await prisma.user.create({ data: { email: `consolidation-off-${Date.now()}@example.invalid`, name: 'Consolidation Off Test' } });
    const previousFlag = process.env.MINDMIRROR_CONSOLIDATION_ENABLED;
    process.env.MINDMIRROR_CONSOLIDATION_ENABLED = 'off';
    try {
      const calls: string[] = [];
      const spy: ModelProvider = {
        label: 'Consolidation off spy',
        async run<T>(purpose: ModelPurpose): Promise<T> {
          calls.push(purpose);
          if (purpose === 'extraction') return { hypotheses: [{ claim: 'Prefers concise written summaries', category: 'decision_style', scope: 'work', confidence: 0.4, evidenceQuote: 'concise written summaries', polarity: 'support' }] } as T;
          if (purpose === 'hypothesis_update') return { updates: [] } as T;
          if (purpose === 'consolidation') throw new Error('consolidation must be disabled');
          throw new Error('Unexpected provider purpose');
        },
      };
      const result = await submitInterview(owner.id, 'I prefer concise written summaries.', {}, { provider: spy, skipProbe: true });
      expect('consolidation' in result ? result.consolidation : undefined).toMatchObject({ status: 'disabled', rulesCreated: 0, evidenceLinks: 0 });
      expect(result.hypothesis).toMatchObject({ title: 'Prefers concise written summaries' });
      expect(calls).toEqual(['extraction']);
      expect(await prisma.evidence.count({ where: { userId: owner.id } })).toBe(1);
      expect(await prisma.cognitiveItem.count({ where: { userId: owner.id } })).toBe(1);
      expect(await prisma.modelRun.count({ where: { userId: owner.id, purpose: 'consolidation' } })).toBe(0);
      const interviewRun = await prisma.modelRun.findFirstOrThrow({ where: { userId: owner.id, purpose: 'interview' } });
      expect(interviewRun.resultMeta).toMatchObject({ memoryConsolidationEnabled: false });
    } finally {
      if (previousFlag === undefined) delete process.env.MINDMIRROR_CONSOLIDATION_ENABLED;
      else process.env.MINDMIRROR_CONSOLIDATION_ENABLED = previousFlag;
      await prisma.user.delete({ where: { id: owner.id } }).catch(() => undefined);
    }
  });
});

it('merges duplicate candidate hypotheses into an existing cognitive item', async () => {
  const user = await prisma.user.create({ data: { email: `dedupe-${Date.now()}@example.invalid`, name: 'Dedupe Test' } });
  try {
    const statement = 'The speaker writes down knowns and unknowns when work is unfamiliar or uncertain.';
    const existing = await prisma.cognitiveItem.create({ data: { userId: user.id, title: statement, description: statement, category: 'decision', status: 'hypothesis', confidence: 0.6 } });
    const provider: ModelProvider = {
      label: 'Dedupe provider',
      async run<T>(purpose: ModelPurpose): Promise<T> {
        if (purpose === 'extraction') return { hypotheses: [{ claim: statement, category: 'decision', scope: 'work', confidence: 0.65, evidenceQuote: 'knowns and unknowns', polarity: 'support' }] } as T;
        if (purpose === 'hypothesis_update') return { updates: [] } as T;
        if (purpose === 'consolidation') return { rules: [], notes: '' } as T;
        if (purpose === 'probe_design') return { bestProbe: '', why: 'duplicate already explains evidence', targetItemIds: [], expectedSignal: '' } as T;
        throw new Error('Unexpected provider purpose');
      },
    };
    const result = await submitInterview(user.id, 'When work is unfamiliar, I write down knowns and unknowns first.', {}, { provider });
    expect(result.hypothesis?.id).toBe(existing.id);
    expect(await prisma.cognitiveItem.count({ where: { userId: user.id } })).toBe(1);
    expect(await prisma.cognitiveItemEvidence.count({ where: { cognitiveItemId: existing.id } })).toBe(1);
  } finally {
    await prisma.user.delete({ where: { id: user.id } }).catch(() => undefined);
  }
});

it('skips probe-design provider calls when there are no open or candidate hypotheses', async () => {
  const user = await prisma.user.create({ data: { email: `probe-skip-${Date.now()}@example.invalid`, name: 'Probe Skip Test' } });
  try {
    const calls: string[] = [];
    const provider: ModelProvider = {
      label: 'Probe skip provider',
      async run<T>(purpose: ModelPurpose): Promise<T> {
        calls.push(purpose);
        if (purpose === 'extraction') return { hypotheses: [] } as T;
        if (purpose === 'hypothesis_update') return { updates: [] } as T;
        if (purpose === 'probe_design') throw new Error('probe_design should be skipped');
        throw new Error('Unexpected provider purpose');
      },
    };
    const result = await submitInterview(user.id, 'A concrete event with no generalizable hypothesis.', {}, { provider });
    expect(result.bestProbe).toBeNull();
    expect(calls).toEqual(['extraction']);
    const modelRun = await prisma.modelRun.findFirstOrThrow({ where: { userId: user.id }, orderBy: { createdAt: 'desc' } });
    expect(modelRun.resultMeta).toMatchObject({ probeProviderSkipped: true, probeInputHypothesisCount: 0 });
  } finally {
    await prisma.user.delete({ where: { id: user.id } }).catch(() => undefined);
  }
});

it('uses persisted probe targets to penalize immediate repetition', async () => {
  const user = await prisma.user.create({ data: { email: `probe-repeat-${Date.now()}@example.invalid`, name: 'Probe Repeat Test' } });
  try {
    const item = await prisma.cognitiveItem.create({ data: { userId: user.id, title: 'Uncertain planning hypothesis', description: 'Existing hypothesis', category: 'decision', status: 'hypothesis', confidence: 0.5 } });
    const provider: ModelProvider = {
      label: 'Probe repeat provider',
      async run<T>(purpose: ModelPurpose): Promise<T> {
        if (purpose === 'extraction') return { hypotheses: [] } as T;
        if (purpose === 'hypothesis_update') return { updates: [] } as T;
        if (purpose === 'consolidation') return { rules: [], notes: '' } as T;
        if (purpose === 'probe_design') return { bestProbe: 'What boundary applies?', why: 'Clarify scope.', targetItemIds: [item.id], expectedSignal: 'Boundary' } as T;
        throw new Error('Unexpected provider purpose');
      },
    };
    await submitInterview(user.id, 'First observation.', {}, { provider });
    const firstRun = await prisma.modelRun.findFirstOrThrow({ where: { userId: user.id, purpose: 'interview' }, orderBy: { createdAt: 'desc' } });
    await submitInterview(user.id, 'Second observation.', {}, { provider });
    const secondRun = await prisma.modelRun.findFirstOrThrow({ where: { userId: user.id, purpose: 'interview' }, orderBy: { createdAt: 'desc' } });
    const firstScore = (firstRun.resultMeta as { probeScore?: number }).probeScore ?? 0;
    const secondScore = (secondRun.resultMeta as { probeScore?: number }).probeScore ?? 0;
    expect(firstScore).toBeGreaterThan(0);
    expect(secondScore).toBeLessThan(firstScore);
    expect(secondRun.resultMeta).toMatchObject({ probeTargetItemIds: [item.id] });
  } finally {
    await prisma.user.delete({ where: { id: user.id } }).catch(() => undefined);
  }
});
