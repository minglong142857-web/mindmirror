import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '../../src/lib/db/prisma';
import { answerDecision, prepareDecision } from '../../src/lib/services/decisions';
import { exportUserData } from '../../src/lib/services/export';
import { MockProvider } from '../../src/lib/llm/providers/mock';
import { ModelOutputValidationError, type ModelProvider, type ModelPurpose } from '../../src/lib/llm/types';

const provider: ModelProvider = {
  label: 'Integration test provider',
  async run<T>() {
    return { applicableRule: 'Test rule', triggerConditions: 'Test trigger', ruleItemId: '', predictedChoice: 'a', predictedReason: 'The written plan reduces risk.', confidence: 0.8, usedItemIds: [], uncertaintyNote: '' } as T;
  },
};

describe('decision persistence workflow', () => {
  let userId: string;
  let scenarioId: string;

  beforeAll(async () => {
    const user = await prisma.user.create({ data: { email: `decision-${Date.now()}@example.invalid`, name: 'Decision Test' } });
    userId = user.id;
    const scenario = await prisma.decisionScenario.create({
      data: { userId, title: 'Choose an approach', prompt: 'Which approach would you choose?', options: ['a', 'b'], contextTags: [] },
    });
    scenarioId = scenario.id;
  });

  afterAll(async () => {
    if (userId) await prisma.user.delete({ where: { id: userId } });
  });

  it('persists a prediction but reveals no prediction fields before the answer', async () => {
    const response = await prepareDecision(userId, scenarioId, { provider });
    expect(response).toEqual({ scenario: { id: scenarioId, title: 'Choose an approach', prompt: 'Which approach would you choose?', options: ['a', 'b'] } });
    expect(JSON.stringify(response)).not.toMatch(/predictedChoice|predictedReason|confidence|predictionId|prediction/i);
    await expect(prisma.prediction.findFirst({ where: { userId, scenarioId } })).resolves.toMatchObject({ choice: 'a', reason: 'The written plan reduces risk.', abstained: true });
    expect((await exportUserData(userId)).predictions).toEqual([]);
  });

  it('evaluates the already-persisted prediction and creates auditable counter-evidence on denial', async () => {
    await prisma.prediction.deleteMany({ where: { userId, scenarioId } });
    const item = await prisma.cognitiveItem.create({ data: { userId, title: 'Uses written plans', description: 'Test item', category: 'test', confidence: 0.7 } });
    const itemEvidence = await prisma.evidence.create({ data: { userId, quote: 'I usually write a plan first.', sourceType: 'test', sensitivity: 'low' } });
    await prisma.cognitiveItemEvidence.create({ data: { userId, cognitiveItemId: item.id, evidenceId: itemEvidence.id, polarity: 'support' } });
    const itemProvider: ModelProvider = { label: 'Item provider', async run<T>() { return { applicableRule: 'Test rule', triggerConditions: 'Test trigger', ruleItemId: '', predictedChoice: 'a', predictedReason: 'The written plan reduces risk.', confidence: 0.8, usedItemIds: [item.id], uncertaintyNote: '' } as T; } };
    await prepareDecision(userId, scenarioId, { provider: itemProvider });
    const savedPrediction = await prisma.prediction.findFirstOrThrow({ where: { userId, scenarioId } });
    const reveal = await answerDecision(userId, scenarioId, 'b', 'I prefer trying the smaller option first.');
    expect(reveal.prediction.id).toBe(savedPrediction.id);
    expect((await exportUserData(userId)).predictions.map((entry) => entry.id)).toEqual([savedPrediction.id]);
    expect(reveal.evaluation).toMatchObject({ choiceCorrect: false });
    expect(await prisma.prediction.count({ where: { userId, scenarioId } })).toBe(1);
    await expect(prisma.evidence.findFirst({ where: { userId, kind: 'counter' } })).resolves.toMatchObject({ sensitivity: 'low' });
    await expect(prisma.userCorrection.findFirst({ where: { userId, correctionType: 'decision_denial' } })).resolves.toMatchObject({ evidenceId: expect.any(String), cognitiveItemId: item.id });
    const correctionLink = await prisma.cognitiveItemEvidence.findFirstOrThrow({ where: { cognitiveItemId: item.id, polarity: 'counter' } });
    expect(correctionLink.note).toContain('contradicted');
    await expect(prisma.cognitiveItem.findUniqueOrThrow({ where: { id: item.id } })).resolves.toMatchObject({ confidence: 0.55 });
  });

  it('excludes expired evidence and expired cognitive items from decision context', async () => {
    const expiredEvidence = await prisma.evidence.create({ data: { userId, quote: 'EXPIRED_DECISION_EVIDENCE', sourceType: 'test', sensitivity: 'low', expiresAt: new Date(Date.now() - 1000) } });
    const activeEvidence = await prisma.evidence.create({ data: { userId, quote: 'EVIDENCE_FOR_EXPIRED_ITEM', sourceType: 'test', sensitivity: 'low' } });
    const expiredItem = await prisma.cognitiveItem.create({ data: { userId, title: 'EXPIRED_DECISION_ITEM', description: 'Expired assumption', category: 'test', status: 'expired' } });
    await prisma.cognitiveItemEvidence.create({ data: { userId, cognitiveItemId: expiredItem.id, evidenceId: activeEvidence.id, polarity: 'support' } });
    const activeItem = await prisma.cognitiveItem.create({ data: { userId, title: 'Active item', description: 'Active assumption', category: 'test' } });
    await prisma.cognitiveItemEvidence.create({ data: { userId, cognitiveItemId: activeItem.id, evidenceId: expiredEvidence.id, polarity: 'support' } });
    let sentInput = '';
    const contextSpy: ModelProvider = { label: 'Context spy', async run<T>(_purpose: ModelPurpose, input: unknown) { sentInput = JSON.stringify(input); return { applicableRule: 'Test rule', triggerConditions: 'Test trigger', ruleItemId: '', predictedChoice: 'a', predictedReason: 'test', confidence: 0.2, usedItemIds: [], uncertaintyNote: '' } as T; } };
    await prepareDecision(userId, scenarioId, { provider: contextSpy });
    expect(sentInput).not.toContain('EXPIRED_DECISION_EVIDENCE');
    expect(sentInput).not.toContain('EXPIRED_DECISION_ITEM');
    expect(sentInput).not.toContain('EVIDENCE_FOR_EXPIRED_ITEM');
  });

  it('omits generic evidence ids from decision model input by default but can reproduce legacy input', async () => {
    const evidence = await prisma.evidence.create({ data: { userId, quote: 'I prefer reversible evidence.', sourceType: 'test', sensitivity: 'low' } });
    const item = await prisma.cognitiveItem.create({ data: { userId, title: 'Prefers reversible tests', description: 'Citation input test', category: 'test', status: 'supported', confidence: 0.7 } });
    await prisma.cognitiveItemEvidence.create({ data: { userId, cognitiveItemId: item.id, evidenceId: evidence.id, polarity: 'support' } });
    const inputs: string[] = [];
    const spyProvider: ModelProvider = { label: 'Citation context spy', async run<T>(_purpose: ModelPurpose, input: unknown) { inputs.push(JSON.stringify(input)); return { applicableRule: 'Test rule', triggerConditions: 'Test trigger', ruleItemId: '', predictedChoice: 'a', predictedReason: 'test', confidence: 0.2, usedItemIds: [], uncertaintyNote: '' } as T; } };
    await prepareDecision(userId, scenarioId, { provider: spyProvider });
    expect(inputs.at(-1)).toContain(item.id);
    expect(inputs.at(-1)).not.toContain(evidence.id);
    await prepareDecision(userId, scenarioId, { provider: spyProvider, decisionContextInputMode: 'legacy-evidence-id' });
    expect(inputs.at(-1)).toContain(evidence.id);
  });

  it('uses a valid mock-only choice and completes an answer evaluation', async () => {
    const scenario = await prisma.decisionScenario.create({ data: { userId, title: 'Mock choice', prompt: 'Pick one.', options: ['first', 'second'], contextTags: [] } });
    await prepareDecision(userId, scenario.id, { provider: new MockProvider() });
    const saved = await prisma.prediction.findFirstOrThrow({ where: { userId, scenarioId: scenario.id } });
    expect(['first', 'second']).toContain(saved.choice);
    expect(saved.reason.toLowerCase()).toContain('mock');
    expect(saved.confidence).toBeLessThanOrEqual(0.1);
    const result = await answerDecision(userId, scenario.id, saved.choice, saved.reason);
    expect(result.evaluation.choiceCorrect).toBe(true);
    expect(result.evaluation.reasonScore).toBe(1);
  });

  it('preserves surrounding whitespace consistently across returned options, prediction, and answer validation', async () => {
    const optionScenario = await prisma.decisionScenario.create({ data: { userId, title: 'Padded option', prompt: 'Pick an exact option.', options: ['  padded choice  ', 'other'], contextTags: [] } });
    const paddedProvider: ModelProvider = {
      label: 'Padded option provider',
      async run<T>() { return { applicableRule: 'Test rule', triggerConditions: 'Test trigger', ruleItemId: '', predictedChoice: '  padded choice  ', predictedReason: 'Exact option text.', confidence: 0.1, usedItemIds: [], uncertaintyNote: '' } as T; },
    };
    const response = await prepareDecision(userId, optionScenario.id, { provider: paddedProvider });
    const returnedOptions = response.scenario.options as string[];
    expect(returnedOptions).toEqual(['  padded choice  ', 'other']);
    const saved = await prisma.prediction.findFirstOrThrow({ where: { userId, scenarioId: optionScenario.id } });
    expect(saved.choice).toBe(returnedOptions[0]);
    const answered = await answerDecision(userId, optionScenario.id, returnedOptions[0], 'Exact option text.');
    expect(answered.answer.actualChoice).toBe(returnedOptions[0]);
    expect(answered.evaluation.choiceCorrect).toBe(true);
  });

  it('rejects a provider choice outside the scenario options without persisting a prediction', async () => {
    await prisma.prediction.deleteMany({ where: { userId, scenarioId } });
    let attempts = 0;
    const inputs: unknown[] = [];
    const invalidProvider: ModelProvider = {
      label: 'Invalid choice provider',
      async run<T>(_purpose: ModelPurpose, input: unknown) { attempts += 1; inputs.push(input); return { applicableRule: 'Test rule', triggerConditions: 'Test trigger', ruleItemId: '', predictedChoice: 'outside', predictedReason: 'invalid', confidence: 0.5, usedItemIds: [], uncertaintyNote: '' } as T; },
    };
    await expect(prepareDecision(userId, scenarioId, { provider: invalidProvider })).rejects.toBeInstanceOf(ModelOutputValidationError);
    expect(attempts).toBe(3);
    const retryInput = inputs[1] as { validationFeedback?: { issues?: Array<{ path?: string; message?: string }> } };
    expect(retryInput.validationFeedback?.issues?.[0]?.path).toBe('predictedChoice');
    expect(retryInput.validationFeedback?.issues?.[0]?.message).toContain('must exactly equal one supplied option');
    await expect(prisma.prediction.count({ where: { userId, scenarioId } })).resolves.toBe(0);
  });
});
