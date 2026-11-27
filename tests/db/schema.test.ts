import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '../../src/lib/db/prisma';

describe('database schema', () => {
  let userId: string;
  let otherUserId: string;

  beforeAll(async () => {
    const user = await prisma.user.create({
      data: { email: `schema-test-${Date.now()}@example.invalid`, name: 'Schema Test' },
    });
    userId = user.id;
    const otherUser = await prisma.user.create({
      data: { email: `schema-test-other-${Date.now()}@example.invalid`, name: 'Other Schema Test' },
    });
    otherUserId = otherUser.id;
  });

  afterAll(async () => {
    if (userId) await prisma.user.delete({ where: { id: userId } });
    if (otherUserId) await prisma.user.delete({ where: { id: otherUserId } });
    await prisma.$disconnect();
  });

  it('rejects a message that references another user\'s conversation', async () => {
    const conversation = await prisma.conversation.create({
      data: { userId: otherUserId, title: 'Other user conversation' },
    });

    await expect(
      prisma.message.create({
        data: {
          userId,
          conversationId: conversation.id,
          role: 'user',
          content: 'This must not cross the user boundary.',
        },
      }),
    ).rejects.toThrow();
  });

  it('rejects optional evidence references to another user\'s conversation or message', async () => {
    const conversation = await prisma.conversation.create({
      data: { userId: otherUserId, title: 'Other user conversation for evidence' },
    });
    const message = await prisma.message.create({
      data: {
        userId: otherUserId,
        conversationId: conversation.id,
        role: 'user',
        content: 'Other user message',
      },
    });

    await expect(
      prisma.evidence.create({
        data: {
          userId,
          quote: 'Cross-user conversation reference',
          sourceType: 'conversation',
          conversationId: conversation.id,
        },
      }),
    ).rejects.toThrow();
    await expect(
      prisma.evidence.create({
        data: {
          userId,
          quote: 'Cross-user message reference',
          sourceType: 'message',
          messageId: message.id,
        },
      }),
    ).rejects.toThrow();
  });

  it('rejects user corrections that reference another user\'s records', async () => {
    const item = await prisma.cognitiveItem.create({
      data: {
        userId: otherUserId,
        title: 'Other user item',
        description: 'Owned by the other user.',
        category: 'style',
      },
    });
    const evidence = await prisma.evidence.create({
      data: {
        userId: otherUserId,
        quote: 'Other user evidence',
        sourceType: 'conversation',
      },
    });

    await expect(
      prisma.userCorrection.create({
        data: {
          userId,
          cognitiveItemId: item.id,
          targetType: 'cognitive_item',
          correctionType: 'deny',
          details: 'Cross-user item reference',
        },
      }),
    ).rejects.toThrow();
    await expect(
      prisma.userCorrection.create({
        data: {
          userId,
          evidenceId: evidence.id,
          targetType: 'evidence',
          correctionType: 'deny',
          details: 'Cross-user evidence reference',
        },
      }),
    ).rejects.toThrow();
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
