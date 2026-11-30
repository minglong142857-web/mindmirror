import { prisma } from '../db/prisma';
import type { Prisma } from '../../generated/prisma/client';
import { canonicalPayloadFromRule, canonicalTriggerConditionSummary, chooseCanonicalTargetId, mergeEvidenceProvenance, parseCanonicalRulePayload, type ConsolidationRulePlan, type EvidenceProvenanceLink } from '../../../core/consolidation';
import { capConfidence, capStatusForEvidenceCount } from '../../../core/confidence-policy';
import { consolidationSchema } from '../llm/schemas';
import { getProviderTelemetry } from '../llm/types';
import { getProvider, runStructured, type ServiceOptions } from './shared';

const activeMemoryStatuses = ['hypothesis', 'supported', 'confirmed', 'disputed'] as const;

function unique(values: string[]): string[] {
  return Array.from(new Set(values.filter((value) => value.trim().length > 0)));
}

function canonicalDescription(rule: ReturnType<typeof canonicalPayloadFromRule>): string {
  const exceptions = rule.exceptions.length
    ? rule.exceptions.map((exception, index) => {
      const checklist = exception.triggerConditions?.length ? ` Trigger checklist: ${canonicalTriggerConditionSummary(exception.triggerConditions)}.` : '';
      return `Exception ${index + 1}: when ${exception.trigger}, ${exception.action} (${exception.polarity}).${checklist}`;
    }).join(' ')
    : 'No exception recorded.';
  return [
    `Canonical conditional rule consolidated across interview rounds.`,
    `Primary: when ${rule.primaryTrigger}, ${rule.primaryAction} (${rule.primaryPolarity}).`,
    exceptions,
    `Boundary: ${rule.boundary || 'none recorded'}`,
    `Activation: ${rule.exceptionActivation}`,
  ].join(' ');
}

function validConsolidationRules(rules: ConsolidationRulePlan[], validItemIds: Set<string>, validEvidenceIds: Set<string>): ConsolidationRulePlan[] {
  const claimedItems = new Set<string>();
  return rules
    .filter((rule) => rule.statement.trim() && rule.primaryTrigger.trim() && rule.primaryAction.trim())
    .map((rule) => {
      const mergedItemIds = unique(rule.mergedItemIds).filter((itemId) => validItemIds.has(itemId) && !claimedItems.has(itemId));
      for (const itemId of mergedItemIds) claimedItems.add(itemId);
      const supersededItemIds = unique(rule.supersededItemIds).filter((itemId) => validItemIds.has(itemId) && !claimedItems.has(itemId));
      for (const itemId of supersededItemIds) claimedItems.add(itemId);
      return {
        ...rule,
        canonicalItemId: validItemIds.has(rule.canonicalItemId) ? rule.canonicalItemId : '',
        mergedItemIds,
        supersededItemIds,
        evidence: rule.evidence.filter((link) => validEvidenceIds.has(link.evidenceId)).map((link) => ({ ...link, note: link.note.slice(0, 500) })),
      };
    });
}

export async function consolidateUserMemory(userId: string, evidenceId: string, options: ServiceOptions = {}) {
  const evidence = await prisma.evidence.findFirst({ where: { id: evidenceId, userId } });
  if (!evidence) throw new Error('Evidence not found for consolidation.');
  const now = new Date();
  const items = await prisma.cognitiveItem.findMany({
    where: { userId, status: { in: [...activeMemoryStatuses] } },
    orderBy: { createdAt: 'asc' },
    include: { evidence: { orderBy: { createdAt: 'asc' }, include: { evidence: true } } },
  });
  if (!items.length) return { status: 'skipped-no-active-items', rulesCreated: 0, rulesUpdated: 0, itemsMerged: 0, itemsSuperseded: 0, evidenceLinks: 0 };

  const activeItems = items.map((item) => ({
    ...item,
    evidence: item.evidence.filter((link) => link.evidence.expiresAt === null || link.evidence.expiresAt > now),
  }));
  const canonicalInputItems = activeItems.filter((item) => parseCanonicalRulePayload(item.canonicalRule)).map((item) => ({ id: item.id, canonicalRule: item.canonicalRule }));
  const validItemIds = new Set(activeItems.map((item) => item.id));
  const validEvidenceIds = new Set(activeItems.flatMap((item) => item.evidence.map((link) => link.evidenceId)));
  if (evidence.expiresAt === null || evidence.expiresAt > now) validEvidenceIds.add(evidence.id);

  const input = {
    newEvidence: { evidenceId: evidence.id, text: evidence.quote, createdAt: evidence.createdAt.toISOString(), kind: evidence.kind },
    temporalSemantics: 'Items and evidence are ordered oldest to newest. Later explicit corrections and reversals supersede earlier broader interpretations.',
    items: activeItems.map((item) => ({
      itemId: item.id,
      title: item.title,
      description: item.description,
      category: item.category,
      scope: item.scope,
      status: item.status,
      confidence: item.confidence,
      createdAt: item.createdAt.toISOString(),
      isCanonical: Boolean(parseCanonicalRulePayload(item.canonicalRule)),
      canonicalRule: parseCanonicalRulePayload(item.canonicalRule),
      evidence: item.evidence.map((link) => ({ evidenceId: link.evidenceId, polarity: link.polarity, note: link.note ?? '', quote: link.evidence.quote, createdAt: link.evidence.createdAt.toISOString() })),
    })),
  };
  const provider = getProvider(options.provider);
  const rawPlan = await runStructured(provider, 'consolidation', input, consolidationSchema);
  const rules = validConsolidationRules(rawPlan.rules, validItemIds, validEvidenceIds);
  const providerRun = getProviderTelemetry(provider);
  const providerRunJson = providerRun ? JSON.parse(JSON.stringify(providerRun)) as Record<string, unknown> : undefined;

  return prisma.$transaction(async (tx) => {
    const canonicalTargets: Array<{ id: string; canonicalRule: unknown }> = canonicalInputItems.map((item) => ({ id: item.id, canonicalRule: item.canonicalRule }));
    let rulesCreated = 0;
    let rulesUpdated = 0;
    let itemsMerged = 0;
    let itemsSuperseded = 0;
    let evidenceLinks = 0;
    const appliedRules: Array<Record<string, unknown>> = [];

    for (const rule of rules) {
      const payload = canonicalPayloadFromRule(rule);
      let targetId = chooseCanonicalTargetId(rule, canonicalTargets);
      const existingTarget = targetId ? await tx.cognitiveItem.findFirst({ where: { id: targetId, userId }, include: { evidence: true } }) : null;

      const incomingLinks: EvidenceProvenanceLink[] = [];
      const mergedSources: Array<{ id: string; title: string }> = [];
      for (const mergedItemId of rule.mergedItemIds) {
        if (mergedItemId === targetId) continue;
        const source = await tx.cognitiveItem.findFirst({ where: { id: mergedItemId, userId }, include: { evidence: true } });
        if (!source) continue;
        mergedSources.push({ id: source.id, title: source.title });
        incomingLinks.push(...source.evidence.map((link) => ({ evidenceId: link.evidenceId, polarity: link.polarity as EvidenceProvenanceLink['polarity'], note: link.note })));
      }

      const explicitLinks: EvidenceProvenanceLink[] = rule.evidence.map((link) => ({ evidenceId: link.evidenceId, polarity: link.polarity, note: link.note }));
      const existingLinks: EvidenceProvenanceLink[] = existingTarget?.evidence.map((link) => ({ evidenceId: link.evidenceId, polarity: link.polarity as EvidenceProvenanceLink['polarity'], note: link.note })) ?? [];
      const provenance = mergeEvidenceProvenance(existingLinks, mergeEvidenceProvenance(incomingLinks, explicitLinks));
      const evidenceCount = provenance.length;
      const derivedStatus = capStatusForEvidenceCount(evidenceCount >= 4 ? 'confirmed' : evidenceCount >= 2 ? 'supported' : 'hypothesis', evidenceCount);
      const itemData = {
        title: payload.statement.slice(0, 180),
        description: canonicalDescription(payload).slice(0, 3900),
        category: 'canonical_rule',
        scope: 'consolidated conditional decision rules',
        status: derivedStatus,
        confidence: capConfidence(rule.confidence, evidenceCount),
        canonicalRule: JSON.parse(JSON.stringify(payload)) as Prisma.InputJsonValue,
        supersededById: null,
        archivedAt: null,
      };

      let target;
      if (existingTarget) {
        target = await tx.cognitiveItem.update({ where: { id: existingTarget.id }, data: itemData });
        rulesUpdated += 1;
      } else {
        target = await tx.cognitiveItem.create({ data: { userId, ...itemData } });
        targetId = target.id;
        rulesCreated += 1;
      }
      canonicalTargets.push({ id: target.id, canonicalRule: payload });

      for (const link of provenance) {
        await tx.cognitiveItemEvidence.upsert({
          where: { cognitiveItemId_evidenceId: { cognitiveItemId: target.id, evidenceId: link.evidenceId } },
          update: { polarity: link.polarity, note: link.note ?? null },
          create: { userId, cognitiveItemId: target.id, evidenceId: link.evidenceId, polarity: link.polarity, note: link.note ?? null },
        });
        evidenceLinks += 1;
      }

      const retiredIds = unique([...rule.mergedItemIds, ...rule.supersededItemIds]).filter((itemId) => itemId !== target.id);
      for (const retiredId of retiredIds) {
        const changed = await tx.cognitiveItem.updateMany({ where: { id: retiredId, userId, status: { in: [...activeMemoryStatuses] } }, data: { status: 'superseded', archivedAt: now, supersededById: target.id } });
        if (changed.count) {
          if (rule.mergedItemIds.includes(retiredId)) itemsMerged += 1;
          else itemsSuperseded += 1;
        }
      }
      appliedRules.push({ ruleKey: payload.ruleKey, canonicalItemId: target.id, mergedItemIds: rule.mergedItemIds, supersededItemIds: rule.supersededItemIds, evidenceCount, confidence: itemData.confidence, mergedSources: mergedSources.map((source) => source.id) });
    }

    await tx.modelRun.create({ data: { userId, purpose: 'consolidation', provider: provider.label, status: 'succeeded', resultMeta: JSON.parse(JSON.stringify({ evidenceId, inputItemCount: activeItems.length, inputCanonicalItemCount: canonicalInputItems.length, outputRuleCount: rules.length, rulesCreated, rulesUpdated, itemsMerged, itemsSuperseded, evidenceLinks, notes: rawPlan.notes.slice(0, 1000), appliedRules, ...(providerRunJson ? { providerRun: providerRunJson } : {}) })) as Prisma.InputJsonValue } });
    return { status: 'applied', rulesCreated, rulesUpdated, itemsMerged, itemsSuperseded, evidenceLinks, appliedRules };
  });
}
