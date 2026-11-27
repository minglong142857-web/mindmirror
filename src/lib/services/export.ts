import { prisma } from '../db/prisma';

export async function exportUserData(userId: string) {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { id: true, email: true, name: true, createdAt: true, updatedAt: true } });
  if (!user) throw new Error('User not found.');
  const [conversations, messages, evidence, cognitiveItems, cognitiveItemEvidence, decisionScenarios, predictions, decisionSamples, predictionEvaluations, shadowTasks, modelRuns, corrections] = await Promise.all([
    prisma.conversation.findMany({ where: { userId } }), prisma.message.findMany({ where: { userId } }), prisma.evidence.findMany({ where: { userId } }),
    prisma.cognitiveItem.findMany({ where: { userId } }), prisma.cognitiveItemEvidence.findMany({ where: { userId } }),
    prisma.decisionScenario.findMany({ where: { userId } }), prisma.prediction.findMany({ where: { userId, evaluation: { isNot: null } } }), prisma.decisionSample.findMany({ where: { userId } }),
    prisma.predictionEvaluation.findMany({ where: { userId } }), prisma.shadowTask.findMany({ where: { userId } }), prisma.modelRun.findMany({ where: { userId } }), prisma.userCorrection.findMany({ where: { userId } }),
  ]);
  const revealedIds = new Set(predictions.map(({ id }) => id));
  const visibleRuns = modelRuns.filter((run) => {
    if (run.purpose !== 'decision_prediction') return true;
    const meta = run.resultMeta;
    return !!meta && typeof meta === 'object' && !Array.isArray(meta)
      && typeof meta.predictionId === 'string' && revealedIds.has(meta.predictionId);
  });
  return { exportedAt: new Date().toISOString(), user, conversations, messages, evidence, cognitiveItems, cognitiveItemEvidence, decisionScenarios, predictions, decisionSamples, predictionEvaluations, shadowTasks, modelRuns: visibleRuns, corrections };
}

export async function deleteUserData(userId: string) {
  return prisma.$transaction(async (tx) => {
    const deleted = await tx.user.deleteMany({ where: { id: userId } });
    if (!deleted.count) throw new Error('User not found.');
    return { deleted: true };
  });
}
