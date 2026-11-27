import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '../../src/lib/db/prisma';
import { answerDecision, prepareDecision } from '../../src/lib/services/decisions';
import type { ModelProvider } from '../../src/lib/llm/types';

const provider: ModelProvider = {
  label: 'Integration test provider',
  async run<T>() {
    return { predictedChoice: 'a', predictedReason: 'The written plan reduces risk.', confidence: 0.8, usedItemIds: [], uncertaintyNote: '' } as T;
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
    await expect(prisma.prediction.findFirst({ where: { userId, scenarioId } })).resolves.toMatchObject({ choice: 'a', reason: 'The written plan reduces risk.' });
  });

  it('evaluates the already-persisted prediction and creates auditable counter-evidence on denial', async () => {
    await prisma.prediction.deleteMany({ where: { userId, scenarioId } });
    await prepareDecision(userId, scenarioId, { provider });
    const savedPrediction = await prisma.prediction.findFirstOrThrow({ where: { userId, scenarioId } });
    const reveal = await answerDecision(userId, scenarioId, 'b', 'I prefer trying the smaller option first.');
    expect(reveal.prediction.id).toBe(savedPrediction.id);
    expect(reveal.evaluation).toMatchObject({ choiceCorrect: false });
    expect(await prisma.prediction.count({ where: { userId, scenarioId } })).toBe(1);
    await expect(prisma.evidence.findFirst({ where: { userId, kind: 'counter' } })).resolves.toMatchObject({ sensitivity: 'low' });
    await expect(prisma.userCorrection.findFirst({ where: { userId, correctionType: 'decision_denial' } })).resolves.toMatchObject({ evidenceId: expect.any(String) });
  });
});
