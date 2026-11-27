import { z } from 'zod';
import { prisma } from '../db/prisma';
import { compareDrafts } from '../domain/shadow';

export async function getShadowTasks(userId: string) {
  return prisma.shadowTask.findMany({ where: { userId }, orderBy: { updatedAt: 'desc' } });
}

export async function createShadowTask(userId: string, input: unknown) {
  const data = z.object({ title: z.string().trim().min(1).max(200), prompt: z.string().trim().min(1).max(4000), draft: z.string().max(12000).optional() }).strict().parse(input);
  return prisma.shadowTask.create({ data: { ...data, userId, status: 'draft' } });
}

export async function saveShadowResult(userId: string, taskId: string, finalText: string, rating: number, feedback: string) {
  const final = z.string().trim().max(12000).parse(finalText);
  const score = z.number().int().min(1).max(5).parse(rating);
  const note = z.string().trim().max(4000).parse(feedback);
  return prisma.$transaction(async (tx) => {
    const task = await tx.shadowTask.findFirst({ where: { id: taskId, userId } });
    if (!task) throw new Error('Shadow task not found.');
    const difference = compareDrafts(task.draft ?? '', final);
    const updated = await tx.shadowTask.update({ where: { id: taskId }, data: { finalText: final, selfRating: score, feedback: note, status: 'completed', completedAt: new Date() } });
    let evidence = null;
    if (difference.editDistance >= 0.2 && task.draft) {
      evidence = await tx.evidence.create({ data: { userId, quote: `User edit: ${note || 'Meaningful revision recorded.'}`, sourceType: 'shadow_task', sourceId: taskId, sensitivity: 'low', kind: 'shadow_edit' } });
      await tx.userCorrection.create({ data: { userId, evidenceId: evidence.id, targetType: 'shadow_task', correctionType: 'meaningful_edit', details: JSON.stringify({ editDistance: difference.editDistance, similarity: difference.similarity, rating: score }) } });
    }
    return { task: updated, difference, evidence };
  });
}
