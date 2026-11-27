import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '../../src/lib/db/prisma';

describe('database schema', () => {
  let userId: string;

  beforeAll(async () => {
    const user = await prisma.user.create({
      data: { email: `schema-test-${Date.now()}@example.invalid`, name: 'Schema Test' },
    });
    userId = user.id;
  });

  afterAll(async () => {
    if (userId) await prisma.user.delete({ where: { id: userId } });
    await prisma.$disconnect();
  });

  it('removes cognitive evidence links with the item but preserves source evidence', async () => {
    const evidence = await prisma.evidence.create({
      data: {
        userId,
        quote: 'I prefer to review a written plan before deciding.',
        sourceType: 'conversation',
        sensitivity: 'low',
      },
    });
    const item = await prisma.cognitiveItem.create({
      data: {
        userId,
        title: 'Prefers written plans',
        description: 'A working hypothesis from one example.',
        category: 'decision_style',
        scope: 'work',
        status: 'hypothesis',
        confidence: 0.4,
      },
    });
    await prisma.cognitiveItemEvidence.create({
      data: {
        userId,
        cognitiveItemId: item.id,
        evidenceId: evidence.id,
        polarity: 'support',
      },
    });

    await prisma.cognitiveItem.delete({ where: { id: item.id } });

    await expect(
      prisma.cognitiveItemEvidence.findMany({ where: { cognitiveItemId: item.id } }),
    ).resolves.toHaveLength(0);
    await expect(prisma.evidence.findUnique({ where: { id: evidence.id } })).resolves.toMatchObject({
      quote: 'I prefer to review a written plan before deciding.',
      userId,
    });
  });
});
