import { prisma } from '../db/prisma';
import { aggregateMetrics } from '../domain/metrics';
import { compareDrafts } from '../domain/shadow';

export async function getMetrics(userId: string) {
  const [evaluations, corrections, shadowTasks, itemCount, evidenceCount, rejectedCount, uncertainItems] = await Promise.all([
    prisma.predictionEvaluation.findMany({ where: { userId }, orderBy: { createdAt: 'asc' } }),
    prisma.userCorrection.count({ where: { userId } }),
    prisma.shadowTask.findMany({ where: { userId, status: 'completed' }, select: { selfRating: true, draft: true, finalText: true } }),
    prisma.cognitiveItem.count({ where: { userId, status: { not: 'expired' } } }),
    prisma.evidence.count({ where: { userId } }),
    prisma.cognitiveItem.count({ where: { userId, status: 'rejected' } }),
    prisma.cognitiveItem.findMany({ where: { userId, status: { in: ['hypothesis', 'supported', 'disputed'] } }, orderBy: { confidence: 'asc' }, distinct: ['scope'], take: 3, select: { scope: true, confidence: true } }),
  ]);
  const ratings = shadowTasks.flatMap(({ selfRating }) => selfRating === null ? [] : [selfRating]);
  const edits = shadowTasks.flatMap(({ draft, finalText }) => draft && finalText !== null ? [compareDrafts(draft, finalText).editDistance] : []);
  return {
    ...aggregateMetrics({ evaluations, correctionCount: corrections, evaluatedCount: evaluations.length }),
    shadowTaskCount: shadowTasks.length,
    averageShadowRating: ratings.length ? ratings.reduce((sum, rating) => sum + rating, 0) / ratings.length : null,
    shadowAcceptanceRate: ratings.length ? ratings.filter((rating) => rating >= 4).length / ratings.length : null,
    averageShadowEdit: edits.length ? edits.reduce((sum, edit) => sum + edit, 0) / edits.length : null,
    cognitiveItemCount: itemCount,
    evidenceCount,
    correctionCount: corrections,
    rejectedCount,
    uncertainItems,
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
