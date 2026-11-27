import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '../../src/lib/db/prisma';
import { deleteEvidence, denyCognitiveItem } from '../../src/lib/services/cognition';
import { exportUserData, deleteUserData } from '../../src/lib/services/export';

describe('privacy and cognition controls', () => {
  let userId: string;
  let itemId: string;
  let evidenceId: string;
  beforeAll(async () => {
    userId = (await prisma.user.create({ data: { email: `privacy-${Date.now()}@example.invalid`, name: 'Privacy Test' } })).id;
    const evidence = await prisma.evidence.create({ data: { userId, quote: 'I like clear plans.', sourceType: 'interview', kind: 'observation' } });
    evidenceId = evidence.id;
    const item = await prisma.cognitiveItem.create({ data: { userId, title: 'Likes clear plans', description: 'A working hypothesis.', category: 'style', confidence: 0.6 } });
    itemId = item.id;
    await prisma.cognitiveItemEvidence.create({ data: { userId, cognitiveItemId: itemId, evidenceId, polarity: 'support' } });
  });
  afterAll(async () => { if (userId && await prisma.user.findUnique({ where: { id: userId } })) await prisma.user.delete({ where: { id: userId } }); });

  it('records explicit denial and counter-evidence without erasing prior evidence', async () => {
    await denyCognitiveItem(userId, itemId, 'That does not describe me.');
    await expect(prisma.cognitiveItem.findFirst({ where: { id: itemId, userId } })).resolves.toMatchObject({ status: 'rejected', confidence: 0 });
    await expect(prisma.cognitiveItemEvidence.findFirst({ where: { userId, cognitiveItemId: itemId, polarity: 'denial' } })).resolves.toBeTruthy();
    await expect(prisma.userCorrection.findFirst({ where: { userId, cognitiveItemId: itemId, correctionType: 'deny' } })).resolves.toBeTruthy();
    await expect(prisma.evidence.findFirst({ where: { id: evidenceId, userId } })).resolves.toBeTruthy();
  });

  it('recomputes item confidence after evidence deletion and exports only owned records', async () => {
    const otherId = (await prisma.user.create({ data: { email: `privacy-other-${Date.now()}@example.invalid`, name: 'Other User' } })).id;
    const otherEvidence = await prisma.evidence.create({ data: { userId: otherId, quote: 'Private other data', sourceType: 'test' } });
    await expect(deleteEvidence(userId, otherEvidence.id)).rejects.toThrow('Evidence not found.');
    await expect(prisma.evidence.findFirst({ where: { id: otherEvidence.id, userId: otherId } })).resolves.toBeTruthy();
    const data = await exportUserData(userId);
    expect(data.evidence).toHaveLength(2);
    expect(JSON.stringify(data)).not.toContain('Private other data');
    await deleteEvidence(userId, evidenceId);
    const denial = await prisma.cognitiveItemEvidence.findFirstOrThrow({ where: { userId, cognitiveItemId: itemId, polarity: 'denial' } });
    await deleteEvidence(userId, denial.evidenceId);
    await expect(prisma.cognitiveItem.findFirst({ where: { id: itemId, userId } })).resolves.toMatchObject({ confidence: 0.25, status: 'hypothesis' });
    await prisma.user.delete({ where: { id: otherId } });
  });

  it('deletes all owned rows transactionally', async () => {
    const data = await exportUserData(userId);
    expect(data.user.id).toBe(userId);
    await deleteUserData(userId);
    await expect(prisma.user.findUnique({ where: { id: userId } })).resolves.toBeNull();
    userId = '';
  });
});
