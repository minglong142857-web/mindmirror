import { prisma } from '../db/prisma';
import { aggregateMetrics } from '../domain/metrics';

export async function getMetrics(userId: string) {
  const [evaluations, corrections, shadowTasks, itemCount, evidenceCount] = await Promise.all([
    prisma.predictionEvaluation.findMany({ where: { userId }, orderBy: { createdAt: 'asc' } }),
    prisma.userCorrection.count({ where: { userId } }),
    prisma.shadowTask.findMany({ where: { userId, status: 'completed' }, select: { selfRating: true, completedAt: true } }),
    prisma.cognitiveItem.count({ where: { userId, status: { not: 'expired' } } }),
    prisma.evidence.count({ where: { userId } }),
  ]);
  return {
    ...aggregateMetrics({ evaluations, correctionCount: corrections, evaluatedCount: evaluations.length }),
    shadowTaskCount: shadowTasks.length,
    averageShadowRating: shadowTasks.length ? shadowTasks.reduce((sum, task) => sum + (task.selfRating ?? 0), 0) / shadowTasks.length : null,
    cognitiveItemCount: itemCount,
    evidenceCount,
  };
}

export async function getDashboard(userId: string) {
  const [metrics, openItems, latestEvaluation, latestProbe] = await Promise.all([
    getMetrics(userId),
    prisma.cognitiveItem.findMany({ where: { userId, status: { in: ['hypothesis', 'supported', 'disputed'] } }, orderBy: { updatedAt: 'desc' }, take: 5, include: { evidence: { include: { evidence: true } } } }),
    prisma.predictionEvaluation.findFirst({ where: { userId }, orderBy: { createdAt: 'desc' }, include: { prediction: true, decisionSample: true } }),
    prisma.modelRun.findFirst({ where: { userId, purpose: 'interview', status: 'succeeded' }, orderBy: { createdAt: 'desc' } }),
  ]);
  return { metrics, openItems, latestEvaluation, latestProbe };
}
