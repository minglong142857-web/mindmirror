import { z } from 'zod';
import { prisma } from '../db/prisma';
import { chooseProbe } from '../../../core/active-probe';
import { selectContextEvidence } from '../../../core/context-budget';
import { capConfidence, capStatusForEvidenceCount, maxConfidenceForEvidenceCount } from '../../../core/confidence-policy';
import { memoryConsolidationEnabled } from '../../../core/consolidation';
import { findDuplicateHypothesis } from '../../../core/hypothesis-dedupe';
import { buildModelContext } from '../llm/context';
import { extractionSchema, hypothesisUpdateSchema, probeDesignSchema } from '../llm/schemas';
import { getProviderTelemetry } from '../llm/types';
import { consolidateUserMemory } from './consolidation';
import { getProvider, runStructured, shortText, type ServiceOptions } from './shared';

const interviewContextSchema = z.object({ title: z.string().trim().max(160).optional(), scope: z.string().trim().max(120).default('general'), sensitivity: z.enum(['low', 'medium', 'high']).default('low'), allowThirdPartyProcessing: z.boolean().default(false) });

export async function submitInterview(userId: string, text: string, context: unknown = {}, options: ServiceOptions = {}) {
  const content = shortText.parse(text);
  const parsedContext = interviewContextSchema.parse(context);
  if (parsedContext.sensitivity === 'high' && !parsedContext.allowThirdPartyProcessing) {
    return prisma.$transaction(async (tx) => {
      const conversation = await tx.conversation.create({ data: { userId, title: parsedContext.title || content.slice(0, 80) } });
      const message = await tx.message.create({ data: { userId, conversationId: conversation.id, role: 'user', content } });
      const evidence = await tx.evidence.create({ data: { userId, quote: content, sourceType: 'interview', sensitivity: 'high', kind: 'observation', conversationId: conversation.id, messageId: message.id } });
      return { conversationId: conversation.id, messageId: message.id, evidence, hypothesis: null, bestProbe: null, localOnly: true };
    });
  }
  const provider = getProvider(options.provider);
  const consolidationEnabled = options.consolidationEnabled ?? memoryConsolidationEnabled();
  const priorEvidence = await prisma.evidence.findMany({
    where: { userId, OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }] },
    orderBy: { createdAt: 'desc' }, take: 30,
  });
  const contextBudget = selectContextEvidence(priorEvidence.map((item) => ({ id: item.id, summary: item.quote, sensitivity: item.sensitivity, updatedAt: item.createdAt })), {
    maxEntries: Number(process.env.MINDMIRROR_CONTEXT_MAX_ENTRIES ?? 20),
    maxChars: Number(process.env.MINDMIRROR_CONTEXT_MAX_CHARS ?? 6000),
  });
  const modelContext = buildModelContext({ evidence: contextBudget.selected });
  const openItems = await prisma.cognitiveItem.findMany({
    where: { userId, status: { in: ['hypothesis', 'supported', 'confirmed', 'disputed'] } },
    orderBy: { updatedAt: 'desc' }, take: 30, include: { evidence: true },
  });
  const recentInterviewRuns = await prisma.modelRun.findMany({
    where: { userId, purpose: 'interview', status: 'succeeded' }, orderBy: { createdAt: 'desc' }, take: 50,
  });
  const lastProbedAtByItemId = new Map<string, string>();
  for (const run of recentInterviewRuns) {
    const meta = run.resultMeta && typeof run.resultMeta === 'object' && !Array.isArray(run.resultMeta) ? run.resultMeta as Record<string, unknown> : {};
    const targets = Array.isArray(meta.probeTargetItemIds) ? meta.probeTargetItemIds.filter((item): item is string => typeof item === 'string') : [];
    for (const itemId of targets) if (!lastProbedAtByItemId.has(itemId)) lastProbedAtByItemId.set(itemId, run.createdAt.toISOString());
  }
  const rawExtraction = await runStructured(provider, 'extraction', { text: content, context: parsedContext, priorEvidence: modelContext }, extractionSchema);
  const extraction = {
    ...rawExtraction,
    hypotheses: rawExtraction.hypotheses.map((item) => ({ ...item, confidence: capConfidence(item.confidence, 1) })),
  };
  const legacyUpdateItems = openItems.filter((item) => !item.canonicalRule);
  const update = legacyUpdateItems.length ? await runStructured(provider, 'hypothesis_update', {
    newEvidence: content,
    items: legacyUpdateItems.map((item) => ({ itemId: item.id, claim: item.title, status: item.status, confidence: item.confidence, scope: item.scope })),
  }, hypothesisUpdateSchema) : { updates: [] };
  const hypothesis = extraction.hypotheses[0];
  const scoringHypotheses = [
    ...openItems.map((item) => ({ id: item.id, confidence: item.confidence, evidenceCount: item.evidence.length, status: item.status, lastProbedAt: lastProbedAtByItemId.get(item.id) ?? null })),
    ...extraction.hypotheses.map((item, index) => ({ id: `candidate-${index}`, confidence: item.confidence, evidenceCount: 1, status: 'hypothesis' })),
  ];
  const probeInputHypotheses = [
    ...openItems.filter((item) => item.status === 'hypothesis' || item.status === 'disputed').slice(0, 5).map((item) => ({ itemId: item.id, claim: item.title, category: item.category, scope: item.scope ?? 'general', confidence: item.confidence })),
    ...extraction.hypotheses.slice(0, 2).map((item, index) => ({ itemId: `candidate-${index}`, claim: item.claim, category: item.category, scope: item.scope, confidence: item.confidence })),
  ];
  const emptyProbe = { bestProbe: '', why: 'No open or candidate hypothesis needs a probe.', targetItemIds: [] as string[], expectedSignal: '' };
  const rawProbe = options.skipProbe
    ? emptyProbe
    : probeInputHypotheses.length
      ? await runStructured(provider, 'probe_design', { hypotheses: probeInputHypotheses, context: modelContext }, probeDesignSchema)
      : emptyProbe;
  const defaultTarget = hypothesis ? 'candidate-0' : probeInputHypotheses[0]?.itemId ? String(probeInputHypotheses[0].itemId) : null;
  const candidateProbe = {
    question: rawProbe.bestProbe,
    expectedSignal: rawProbe.expectedSignal,
    targetItemIds: rawProbe.targetItemIds.length ? rawProbe.targetItemIds : defaultTarget ? [defaultTarget] : [],
    sensitivity: parsedContext.sensitivity,
  };
  const probeDecision = chooseProbe({ hypotheses: scoringHypotheses, candidates: [candidateProbe], minScore: 0.08 });
  const probe = probeDecision.decision === 'probe' ? rawProbe : null;
  const duplicateHypothesis = hypothesis ? findDuplicateHypothesis(
    { title: hypothesis.claim, statement: hypothesis.claim },
    legacyUpdateItems.map((item) => ({ id: item.id, title: item.title, statement: item.description })),
  ) : null;

  const providerRun = getProviderTelemetry(provider);
  const providerRunJson = providerRun ? JSON.parse(JSON.stringify(providerRun)) : undefined;
  const persisted = await prisma.$transaction(async (tx) => {
    const conversation = await tx.conversation.create({ data: { userId, title: parsedContext.title || content.slice(0, 80) } });
    const message = await tx.message.create({ data: { userId, conversationId: conversation.id, role: 'user', content } });
    const evidence = await tx.evidence.create({ data: { userId, quote: content, sourceType: 'interview', sensitivity: parsedContext.sensitivity, kind: 'observation', conversationId: conversation.id, messageId: message.id } });
    const updateByItemId = new Map(update.updates.map((row) => [row.itemId, row]));
    for (const item of openItems) {
      const row = updateByItemId.get(item.id);
      if (!row) continue;
      const evidenceCount = await tx.cognitiveItemEvidence.count({ where: { cognitiveItemId: item.id } }) + 1;
      const cappedConfidence = Math.min(Math.max(0, Math.min(1, row.confidence)), maxConfidenceForEvidenceCount(evidenceCount));
      await tx.cognitiveItem.update({ where: { id: item.id }, data: { title: row.claim?.trim() || item.title, scope: row.scope?.trim() || item.scope, status: capStatusForEvidenceCount(row.status, evidenceCount), confidence: cappedConfidence } });
      const polarity = row.status === 'rejected' || row.status === 'disputed' ? 'counter' : row.status === 'supported' || row.status === 'confirmed' ? 'support' : 'context';
      await tx.cognitiveItemEvidence.upsert({
        where: { cognitiveItemId_evidenceId: { cognitiveItemId: item.id, evidenceId: evidence.id } },
        update: {},
        create: { userId, cognitiveItemId: item.id, evidenceId: evidence.id, polarity, note: row.explanation.slice(0, 500) },
      });
      if (row.status === 'rejected') await tx.userCorrection.create({ data: { userId, cognitiveItemId: item.id, evidenceId: evidence.id, targetType: 'cognitive_item', correctionType: 'explicit_denial', details: row.explanation.slice(0, 1000) } });
    }
    let savedHypothesis = null;
    if (hypothesis) {
      if (duplicateHypothesis) {
        const existingItem = openItems.find((item) => item.id === duplicateHypothesis.item.id);
        if (!existingItem) throw new Error('Duplicate hypothesis target disappeared.');
        const evidenceCount = existingItem.evidence.length + 1;
        const cappedConfidence = capConfidence(hypothesis.confidence, evidenceCount);
        const nextConfidence = hypothesis.polarity === 'counter' ? Math.min(existingItem.confidence, cappedConfidence) : hypothesis.polarity === 'support' ? Math.max(existingItem.confidence, cappedConfidence) : existingItem.confidence;
        const item = await tx.cognitiveItem.update({ where: { id: existingItem.id }, data: { confidence: nextConfidence } });
        await tx.cognitiveItemEvidence.upsert({
          where: { cognitiveItemId_evidenceId: { cognitiveItemId: item.id, evidenceId: evidence.id } },
          update: {},
          create: { userId, cognitiveItemId: item.id, evidenceId: evidence.id, polarity: hypothesis.polarity, note: hypothesis.evidenceQuote.slice(0, 500) },
        });
        savedHypothesis = item;
      } else {
        const item = await tx.cognitiveItem.create({ data: { userId, title: hypothesis.claim, description: `Candidate assumption: ${hypothesis.claim}`, category: hypothesis.category, scope: hypothesis.scope || parsedContext.scope, status: 'hypothesis', confidence: Math.max(0, Math.min(1, hypothesis.confidence)) } });
        await tx.cognitiveItemEvidence.create({ data: { userId, cognitiveItemId: item.id, evidenceId: evidence.id, polarity: hypothesis.polarity, note: hypothesis.evidenceQuote.slice(0, 500) } });
        savedHypothesis = item;
      }
    }
    await tx.modelRun.create({ data: { userId, purpose: 'interview', provider: provider.label, status: 'succeeded', resultMeta: { candidateCount: extraction.hypotheses.length, duplicateHypothesisMerged: Boolean(duplicateHypothesis), duplicateHypothesisSimilarity: duplicateHypothesis?.similarity ?? null, updateCount: update.updates.length, bestProbe: probe?.bestProbe.trim() || null, probeTargetItemIds: probe ? candidateProbe.targetItemIds : [], probeInputHypothesisCount: probeInputHypotheses.length, probeProviderSkipped: probeInputHypotheses.length === 0, probeDecision: probeDecision.decision, probeScore: probeDecision.best?.score.score ?? null, contextEvidenceCount: contextBudget.selected.length, contextDroppedCount: contextBudget.dropped.length, contextEstimatedChars: contextBudget.estimatedChars, memoryConsolidationEnabled: consolidationEnabled, ...(providerRunJson ? { providerRun: providerRunJson } : {}) } } });
    return { conversationId: conversation.id, messageId: message.id, evidence, hypothesis: savedHypothesis, bestProbe: probe?.bestProbe.trim() || null, localOnly: false };
  });
  const consolidation = consolidationEnabled
    ? await consolidateUserMemory(userId, persisted.evidence.id, { provider })
    : { status: 'disabled', rulesCreated: 0, rulesUpdated: 0, itemsMerged: 0, itemsSuperseded: 0, evidenceLinks: 0 };
  return { ...persisted, consolidation };
}
