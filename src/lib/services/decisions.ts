import { z } from 'zod';
import { prisma } from '../db/prisma';
import { calibrateConfidence } from '../../../core/confidence-calibration';
import { maxPredictionConfidenceForEvidenceCount } from '../../../core/confidence-policy';
import { decideAbstention } from '../../../core/selective-abstention';
import { anyScenarioEvidenceVerbatim, fuseTriggerVerificationWithSeverity, isStakeholderExceptionRule, sanitizeScenarioEvidence, stakeholderExceptionBlocked, type TriggerFusionOutcome, type TriggerFusionResult, type TriggerVerification } from '../../../core/trigger-boundary';
import { selectContextEvidence } from '../../../core/context-budget';
import { formatCanonicalRuleForContext, parseCanonicalRulePayload } from '../../../core/consolidation';
import { repairUniqueNearExactCitationIds } from '../../../core/citation-repair';
import { evaluatePrediction } from '../domain/decisions';
import { buildModelContext } from '../llm/context';
import { decisionPredictionSchema, decisionRuleFirstSchema, triggerVerificationSchema } from '../llm/schemas';
import { getProviderTelemetry } from '../llm/types';
import { getProvider, runStructured, reasonText, type ServiceOptions, shortText } from './shared';

export async function prepareDecision(userId: string, scenarioId: string, options: ServiceOptions & { decisionContextInputMode?: 'legacy-evidence-id' | 'item-only'; decisionPromptMode?: 'baseline' | 'rule-first' } = {}) {
  const id = shortText.parse(scenarioId);
  const scenario = await prisma.decisionScenario.findFirst({ where: { id, userId, status: { not: 'archived' } } });
  if (!scenario) throw new Error('Scenario not found.');
  const scenarioOptions = z.array(z.string().refine((option) => option.trim().length > 0)).min(1).parse(scenario.options);
  const items = await prisma.cognitiveItem.findMany({ where: { userId, status: { in: ['hypothesis', 'supported', 'confirmed', 'disputed'] } }, include: { evidence: { include: { evidence: true } } } });
  const now = new Date();
  const hasCanonicalRules = items.some((item) => parseCanonicalRulePayload(item.canonicalRule));
  const decisionItems = hasCanonicalRules ? items.filter((item) => parseCanonicalRulePayload(item.canonicalRule)) : items;
  const contextEvidence = decisionItems.flatMap((item) => {
    const activeLinks = item.evidence.filter((link) => link.evidence.expiresAt === null || link.evidence.expiresAt > now);
    const canonicalRule = parseCanonicalRulePayload(item.canonicalRule);
    if (canonicalRule) {
      const provenance = activeLinks.map((link) => ({ evidenceId: link.evidence.id, polarity: link.polarity as 'support' | 'counter' | 'context' | 'denial', note: link.note, quote: link.evidence.quote, createdAt: link.evidence.createdAt }));
      const latestEvidenceAt = activeLinks.reduce<Date>((latest, link) => link.evidence.createdAt > latest ? link.evidence.createdAt : latest, item.updatedAt);
      return [{
        id: item.id,
        itemId: item.id,
        summary: formatCanonicalRuleForContext(canonicalRule, provenance),
        sensitivity: activeLinks.some((link) => link.evidence.sensitivity === 'high') ? 'high' : activeLinks.some((link) => link.evidence.sensitivity === 'medium') ? 'medium' : 'low',
        polarity: activeLinks.some((link) => link.polarity === 'counter' || link.polarity === 'denial') ? 'counter' : activeLinks.some((link) => link.polarity === 'support') ? 'support' : 'context',
        itemConfidence: item.confidence,
        evidenceCount: activeLinks.length,
        canonical: true,
        updatedAt: latestEvidenceAt,
      }];
    }
    return activeLinks.map((link) => ({ id: link.evidence.id, itemId: item.id, summary: `${item.title}: ${link.evidence.quote}`, sensitivity: link.evidence.sensitivity, polarity: link.polarity, itemConfidence: item.confidence, updatedAt: link.evidence.createdAt }));
  });
  const contextBudget = selectContextEvidence(contextEvidence, { maxEntries: Number(process.env.MINDMIRROR_CONTEXT_MAX_ENTRIES ?? 20), maxChars: Number(process.env.MINDMIRROR_CONTEXT_MAX_CHARS ?? 6000), now });
  const decisionContextInputMode = options.decisionContextInputMode ?? 'item-only';
  const context = buildModelContext({ evidence: contextBudget.selected, omitEvidenceIds: decisionContextInputMode === 'item-only' });
  const provider = getProvider(options.provider);
  const decisionPromptMode = options.decisionPromptMode ?? 'rule-first';
  const predictionSchema = (decisionPromptMode === 'rule-first' ? decisionRuleFirstSchema : decisionPredictionSchema).extend({
    predictedChoice: z.string().refine((choice) => scenarioOptions.includes(choice), { message: 'predictedChoice must exactly equal one supplied option; empty or paraphrased choices are invalid. Express uncertainty through confidence and uncertaintyNote.' }),
  });
  const result = await runStructured(provider, decisionPromptMode === 'rule-first' ? 'decision_prediction_rule_first' : 'decision_prediction', { scenario: { title: scenario.title, prompt: scenario.prompt, options: scenarioOptions }, context }, predictionSchema);
  const validItemIds = new Set(items.map((item) => item.id));
  const citationRepair = repairUniqueNearExactCitationIds(result.usedItemIds, [...validItemIds]);
  const usedItemIds = citationRepair.ids.filter((itemId) => validItemIds.has(itemId));
  const invalidUsedItemIds = result.usedItemIds.filter((itemId) => !validItemIds.has(itemId) && !citationRepair.repaired.some((repair) => repair.from === itemId));
  const invalidUsedItemCount = invalidUsedItemIds.length;
  const usedEvidenceIds = new Set(items.filter((item) => usedItemIds.includes(item.id)).flatMap((item) => item.evidence
    .filter((link) => link.evidence.expiresAt === null || link.evidence.expiresAt > now)
    .map((link) => link.evidence.id)));
  const evidenceCap = maxPredictionConfidenceForEvidenceCount(usedEvidenceIds.size);
  const history = await prisma.predictionEvaluation.findMany({
    where: { userId }, orderBy: { createdAt: 'desc' }, take: 20, include: { prediction: true },
  });
  const confidenceAfterEvidenceCap = Math.min(Math.max(0, Math.min(1, result.confidence)), evidenceCap);
  const complianceRaw = (result as { complianceInterest?: { claim?: boolean; scenarioEvidence?: string; inferenceChain?: string; confidence?: string } }).complianceInterest ?? {};
  const rawChecklist = {
    affectedPartyPresent: (result as { affectedPartyPresent?: boolean }).affectedPartyPresent === true,
    affectedPartyEvidence: String((result as { affectedPartyEvidence?: string }).affectedPartyEvidence ?? ''),
    complianceInterest: {
      claim: complianceRaw.claim === true,
      scenarioEvidence: String(complianceRaw.scenarioEvidence ?? ''),
      inferenceChain: String(complianceRaw.inferenceChain ?? ''),
      confidence: String(complianceRaw.confidence ?? 'weak_inference'),
    },
  };
  const partyEvidenceValid = anyScenarioEvidenceVerbatim(rawChecklist.affectedPartyEvidence, scenario.prompt);
  const complianceEvidenceValid = anyScenarioEvidenceVerbatim(rawChecklist.complianceInterest.scenarioEvidence, scenario.prompt);
  const explicitEvidenceInvalid = rawChecklist.complianceInterest.claim && rawChecklist.complianceInterest.confidence === 'explicit' && !complianceEvidenceValid;
  const checklist = {
    affectedPartyPresent: rawChecklist.affectedPartyPresent,
    affectedPartyComplianceInterest: rawChecklist.complianceInterest.claim,
  };
  const applicableRuleText = String((result as { applicableRule?: string }).applicableRule ?? '');
  const triggerConditionsText = String((result as { triggerConditions?: string }).triggerConditions ?? '');
  const exceptionRule = isStakeholderExceptionRule(`${applicableRuleText} ${triggerConditionsText}`);
  const generatorClaimsException = checklist.affectedPartyPresent && checklist.affectedPartyComplianceInterest;
  let triggerVerification: TriggerVerification | null = null;
  let verifierError: string | null = null;
  let fusionOutcome: TriggerFusionOutcome = 'not-applicable';
  let fusionResult: TriggerFusionResult | null = null;
  if (decisionPromptMode === 'rule-first' && exceptionRule && generatorClaimsException) {
    try {
      const sanitizedChecklist = { affectedPartyPresent: rawChecklist.affectedPartyPresent, affectedPartyEvidence: sanitizeScenarioEvidence(rawChecklist.affectedPartyEvidence, scenario.prompt), complianceInterest: { ...rawChecklist.complianceInterest, scenarioEvidence: sanitizeScenarioEvidence(rawChecklist.complianceInterest.scenarioEvidence, scenario.prompt) } };
      const verifierTimeoutMs = Number(process.env.MINDMIRROR_VERIFIER_TIMEOUT_MS ?? 90000);
      const verifierCall = runStructured(provider, 'trigger_verification', { scenario: { title: scenario.title, prompt: scenario.prompt }, applicableRule: applicableRuleText, triggerConditions: triggerConditionsText, generatorChecklist: sanitizedChecklist, evidenceNote: 'The scenarioEvidence fields below have been filtered to verbatim scenario excerpts only; judge grounding from these excerpts and the inferenceChain.', localEvidenceCheck: { partyEvidenceVerbatim: partyEvidenceValid, complianceEvidenceVerbatim: complianceEvidenceValid, explicitEvidenceInvalid } }, triggerVerificationSchema);
      verifierCall.catch(() => undefined);
      triggerVerification = await Promise.race([verifierCall, new Promise<never>((_resolve, reject) => setTimeout(() => reject(Object.assign(new Error('verifier-timeout'), { name: 'VerifierTimeoutError' })), verifierTimeoutMs))]);
      fusionResult = fuseTriggerVerificationWithSeverity(triggerVerification, { anyVerbatimScenarioEvidence: partyEvidenceValid || complianceEvidenceValid, explicitEvidenceInvalid });
      fusionOutcome = fusionResult.outcome;
    } catch (error) {
      if (!(error instanceof Error && (error.name === 'ModelOutputValidationError' || error.name === 'VerifierTimeoutError'))) throw error;
      verifierError = error.name === 'VerifierTimeoutError' ? 'verifier-timeout' : 'provider-output-validation-error';
      fusionOutcome = 'insufficient-evidence';
    }
  }
  const verifierBlocked = fusionOutcome === 'exception-blocked' || fusionOutcome === 'insufficient-evidence';
  const verifierOverride = generatorClaimsException && verifierBlocked;
  const generatorMismatch = decisionPromptMode === 'rule-first' && stakeholderExceptionBlocked(applicableRuleText, triggerConditionsText, checklist);
  const triggerChecklistMismatch = generatorMismatch || verifierBlocked;
  const triggerBlockReason = verifierBlocked ? (fusionOutcome === 'exception-blocked' ? 'trigger-verifier-contradicted' : 'trigger-insufficient-evidence') : (generatorMismatch ? 'trigger-checklist-mismatch' : '');
  const fusionPenalty = fusionResult?.confidencePenalty ?? null;
  const confidenceAfterTriggerGuard = triggerChecklistMismatch ? (fusionPenalty !== null && fusionPenalty > 0 ? confidenceAfterEvidenceCap * fusionPenalty : 0) : confidenceAfterEvidenceCap * (fusionPenalty ?? 1);
  const calibration = calibrateConfidence(confidenceAfterTriggerGuard, history.map((row) => ({ confidence: row.prediction.confidence, correct: row.choiceCorrect })));
  const finalConfidence = calibration.confidence;
  const baseAbstention = decideAbstention({ evidenceBasisCount: usedEvidenceIds.size, citedItemCount: usedItemIds.length, confidence: finalConfidence });
  const abstention = { abstain: baseAbstention.abstain || triggerChecklistMismatch, reasons: [...baseAbstention.reasons, ...(triggerBlockReason ? [triggerBlockReason] : [])] };
  const providerRun = getProviderTelemetry(provider);
  const providerRunJson = providerRun ? JSON.parse(JSON.stringify(providerRun)) : undefined;
  const prediction = await prisma.$transaction(async (tx) => {
    const created = await tx.prediction.create({ data: { userId, scenarioId: id, choice: result.predictedChoice, reason: result.predictedReason, confidence: finalConfidence, usedItemIds, abstained: abstention.abstain, abstainReason: abstention.reasons.join(',') || null, provenance: scenario.provenance } });
    await tx.modelRun.create({ data: { userId, purpose: 'decision_prediction', provider: provider.label, status: 'succeeded', resultMeta: { predictionId: created.id, usedItemCount: usedItemIds.length, invalidUsedItemCount, invalidUsedItemIds, repairedUsedItemIds: citationRepair.repaired, contextEvidenceCount: contextBudget.selected.length, contextDroppedCount: contextBudget.dropped.length, contextEstimatedChars: contextBudget.estimatedChars, rawConfidence: result.confidence, confidenceAfterEvidenceCap, confidenceAfterTriggerGuard, triggerChecklistMismatch, triggerChecklist: checklist, rawTriggerChecklist: rawChecklist, triggerVerification: triggerVerification ? JSON.parse(JSON.stringify(triggerVerification)) as object : null, fusionOutcome, fusionReason: fusionResult?.reason ?? null, fusionConfidencePenalty: fusionPenalty, verifierError, verifierOverride, partyEvidenceValid, complianceEvidenceValid, explicitEvidenceInvalid, finalConfidence, evidenceBasisCount: usedEvidenceIds.size, decisionContextInputMode, decisionPromptMode, ruleFirst: decisionPromptMode === 'rule-first' ? { applicableRule: (result as { applicableRule?: string }).applicableRule, triggerConditions: (result as { triggerConditions?: string }).triggerConditions, ruleItemId: (result as { ruleItemId?: string }).ruleItemId, affectedPartyPresent: checklist.affectedPartyPresent, affectedPartyComplianceInterest: checklist.affectedPartyComplianceInterest } : undefined, calibration, abstention, ...(providerRunJson ? { providerRun: providerRunJson } : {}) } } });
    return created;
  });
  void prediction;
  return { scenario: { id: scenario.id, title: scenario.title, prompt: scenario.prompt, options: scenario.options } };
}

export async function answerDecision(userId: string, scenarioId: string, choice: string, reason: string) {
  const id = shortText.parse(scenarioId);
  z.string().min(1).max(12000).parse(choice);
  const parsedReason = reasonText.parse(reason);
  return prisma.$transaction(async (tx) => {
    const scenario = await tx.decisionScenario.findFirst({ where: { id, userId } });
    if (!scenario) throw new Error('Scenario not found.');
    const options = z.array(z.string().refine((option) => option.trim().length > 0)).min(1).parse(scenario.options);
    if (!options.includes(choice)) throw new Error('Invalid answer choice.');
    const prediction = await tx.prediction.findFirst({ where: { userId, scenarioId: id, sample: null }, orderBy: { createdAt: 'desc' } });
    if (!prediction) throw new Error('No pending prediction.');
    const sample = await tx.decisionSample.create({ data: { userId, scenarioId: id, predictionId: prediction.id, actualChoice: choice, actualReason: parsedReason } });
    const evaluation = evaluatePrediction({ choice: prediction.choice, reason: prediction.reason, confidence: prediction.confidence }, { choice, reason: parsedReason });
    const savedEvaluation = await tx.predictionEvaluation.create({ data: { userId, predictionId: prediction.id, decisionSampleId: sample.id, ...evaluation, details: { abstained: prediction.abstained, abstainReason: prediction.abstainReason } } });
    let correction = null;
    if (!evaluation.choiceCorrect && !prediction.abstained) {
      const evidence = await tx.evidence.create({ data: { userId, quote: `Decision correction: expected ${prediction.choice}; user chose ${choice}. ${parsedReason}`.slice(0, 2000), sourceType: 'decision', sourceId: id, sensitivity: 'low', kind: 'counter' } });
      const usedItemIds = z.array(z.string()).catch([]).parse(prediction.usedItemIds ?? []);
      const usedItems = usedItemIds.length ? await tx.cognitiveItem.findMany({ where: { userId, id: { in: usedItemIds }, status: { not: 'expired' } } }) : [];
      for (const item of usedItems) {
        await tx.cognitiveItemEvidence.upsert({
          where: { cognitiveItemId_evidenceId: { cognitiveItemId: item.id, evidenceId: evidence.id } },
          update: {},
          create: { userId, cognitiveItemId: item.id, evidenceId: evidence.id, polarity: 'counter', note: 'Decision answer contradicted a prediction that used this item.' },
        });
        const confidence = Math.max(0.05, Number((item.confidence - 0.15).toFixed(6)));
        await tx.cognitiveItem.update({ where: { id: item.id }, data: { confidence, status: confidence < 0.35 ? 'disputed' : item.status } });
      }
      correction = await tx.userCorrection.create({ data: { userId, cognitiveItemId: usedItems[0]?.id, evidenceId: evidence.id, targetType: 'decision', correctionType: 'decision_denial', details: `Stored prediction ${prediction.id} did not match the user's answer. Affected items: ${usedItems.map((item) => item.id).join(',') || 'none'}.` } });
    }
    return { prediction: { id: prediction.id, choice: prediction.choice, reason: prediction.reason, confidence: prediction.confidence, abstained: prediction.abstained, abstainReason: prediction.abstainReason }, answer: sample, evaluation: savedEvaluation, correction };
  });
}
