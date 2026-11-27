import { z } from 'zod';
import { prisma } from '../db/prisma';
import { CONFIDENCE_INITIAL, updateConfidence } from '../domain/cognition';

export async function listCognitiveItems(userId: string) {
  return prisma.cognitiveItem.findMany({ where: { userId }, include: { evidence: { include: { evidence: true } } }, orderBy: { updatedAt: 'desc' } });
}

export async function editCognitiveItem(userId: string, id: string, input: unknown) {
  const patch = z.object({ title: z.string().trim().min(1).max(200).optional(), description: z.string().trim().min(1).max(4000).optional(), category: z.string().trim().min(1).max(120).optional(), scope: z.string().trim().min(1).max(120).optional() }).strict().parse(input);
  return prisma.cognitiveItem.updateMany({ where: { id, userId }, data: patch }).then(async (result) => {
    if (!result.count) throw new Error('Cognitive item not found.');
    return prisma.cognitiveItem.findFirstOrThrow({ where: { id, userId }, include: { evidence: { include: { evidence: true } } } });
  });
}

export async function denyCognitiveItem(userId: string, id: string, details: string) {
  const note = z.string().trim().min(1).max(2000).parse(details);
  return prisma.$transaction(async (tx) => {
    const item = await tx.cognitiveItem.findFirst({ where: { id, userId } });
    if (!item) throw new Error('Cognitive item not found.');
    const evidence = await tx.evidence.create({ data: { userId, quote: note, sourceType: 'user_correction', sensitivity: 'low', kind: 'denial' } });
    await tx.cognitiveItemEvidence.create({ data: { userId, cognitiveItemId: id, evidenceId: evidence.id, polarity: 'denial', note } });
    await tx.cognitiveItem.update({ where: { id }, data: { confidence: 0, status: 'rejected' } });
    const correction = await tx.userCorrection.create({ data: { userId, cognitiveItemId: id, evidenceId: evidence.id, targetType: 'cognitive_item', correctionType: 'deny', details: note } });
    return { evidence, correction, item: await tx.cognitiveItem.findFirstOrThrow({ where: { id, userId } }) };
  });
}

export async function expireCognitiveItem(userId: string, id: string) {
  const changed = await prisma.cognitiveItem.updateMany({ where: { id, userId }, data: { status: 'expired', archivedAt: new Date() } });
  if (!changed.count) throw new Error('Cognitive item not found.');
  return prisma.cognitiveItem.findFirstOrThrow({ where: { id, userId } });
}

export async function deleteCognitiveItem(userId: string, id: string) {
  const result = await prisma.cognitiveItem.deleteMany({ where: { id, userId } });
  if (!result.count) throw new Error('Cognitive item not found.');
  return { deleted: true };
}

export async function deleteEvidence(userId: string, evidenceId: string) {
  return prisma.$transaction(async (tx) => {
    const links = await tx.cognitiveItemEvidence.findMany({ where: { evidenceId, userId }, include: { cognitiveItem: true } });
    const removed = await tx.evidence.deleteMany({ where: { id: evidenceId, userId } });
    if (!removed.count) throw new Error('Evidence not found.');
    for (const link of links) {
      const remaining = await tx.cognitiveItemEvidence.findMany({ where: { userId, cognitiveItemId: link.cognitiveItemId }, orderBy: { createdAt: 'asc' } });
      let confidence: number = remaining.length ? CONFIDENCE_INITIAL.inferred : 0;
      let status = remaining.length ? 'hypothesis' : 'expired';
      for (const itemLink of remaining) {
        const state = updateConfidence(confidence, itemLink.polarity === 'denial' ? 'denial' : itemLink.polarity === 'counter' ? 'counter' : itemLink.polarity === 'context' ? 'context' : 'support');
        confidence = state.confidence;
        status = state.status;
      }
      if (link.cognitiveItem.status === 'expired') status = 'expired';
      await tx.cognitiveItem.update({ where: { id: link.cognitiveItemId }, data: { confidence, status, archivedAt: status === 'expired' ? link.cognitiveItem.archivedAt ?? new Date() : null } });
    }
    return { deleted: true };
  });
}

export async function editEvidence(userId: string, evidenceId: string, input: unknown) {
  const patch = z.object({ quote: z.string().trim().min(1).max(12000).optional(), sensitivity: z.enum(['low', 'medium', 'high']).optional(), expiresAt: z.coerce.date().nullable().optional() }).strict().parse(input);
  const changed = await prisma.evidence.updateMany({ where: { id: evidenceId, userId }, data: patch });
  if (!changed.count) throw new Error('Evidence not found.');
  return prisma.evidence.findFirstOrThrow({ where: { id: evidenceId, userId } });
}

export async function expireEvidence(userId: string, evidenceId: string) {
  const changed = await prisma.evidence.updateMany({ where: { id: evidenceId, userId }, data: { expiresAt: new Date() } });
  if (!changed.count) throw new Error('Evidence not found.');
  return prisma.evidence.findFirstOrThrow({ where: { id: evidenceId, userId } });
}
