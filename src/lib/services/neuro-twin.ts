import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { prisma } from '../db/prisma';
import {
  CALIBRATION_STIMULI,
  DUEL_SCENARIO_BANK,
  STIMULUS_BY_ID,
  analyzePsycholinguisticCorpus,
  compileNeuroCognitiveDossier,
  createPredictionSealHash,
  fitValuationAndControlPosterior,
  inferOptionSpecFromText,
  matchCanonicalRulesForScenario,
  renderDossierMarkdown,
  selectNextStimulusByADO,
  simulateFiveStageTwinDecision,
  type CalibrationTrialObservation,
  type CanonicalRuleSummary,
  type EpisodicCaseRecord,
  type EvaluatedDuelRecord,
  type FiveStageThoughtTrace,
  type ParadigmId,
  type StructuredOptionSpec,
} from '../../../core/neuro-cognition';
import { DEFAULT_EXCEPTION_ACTIVATION, memoryConsolidationEnabled, parseCanonicalRulePayload } from '../../../core/consolidation';
import { neuroOptionMappingSchema } from '../llm/schemas';
import type { ModelProvider } from '../llm/types';
import { consolidateUserMemory } from './consolidation';
import { getProvider, realProviderConfigured, runStructured } from './shared';

const PARADIGMS: ParadigmId[] = [
  'risk_loss_ambiguity',
  'intertemporal_control',
  'dual_system_conflict',
  'reversal_volatility',
];

const calibrationInputSchema = z.object({
  stimulusId: z.string().trim().min(1).max(80),
  chosenKey: z.enum(['A', 'B']),
  presentationMode: z.enum(['narrative', 'laboratory']).default('narrative'),
  rtMs: z.number().int().min(80).max(120000),
  optionSwitches: z.number().int().min(0).max(200).default(0),
  confidence: z.number().min(0.5).max(1.0).default(0.75),
});

const corpusInputSchema = z.object({
  title: z.string().trim().min(1).max(160).default('个人真实语料片段'),
  content: z.string().trim().min(6).max(24000),
  sourceLabel: z.string().trim().min(1).max(80).default('manual_paste'),
  sensitivity: z.enum(['low', 'medium', 'high']).default('low'),
  manualEpisode: z
    .object({
      title: z.string().trim().min(1).max(160),
      context: z.string().trim().min(1).max(1200),
      chosenAction: z.string().trim().min(1).max(1200),
      rejectedAlternative: z.string().trim().max(1200).optional(),
      outcomeValence: z.number().min(-1).max(1).default(1),
      rationale: z.string().trim().min(1).max(2000),
    })
    .optional(),
});

const sandboxInputSchema = z.object({
  templateId: z.string().trim().max(80).optional(),
  title: z.string().trim().min(1).max(200).optional(),
  prompt: z.string().trim().min(4).max(4000).optional(),
  optionA: z.string().trim().min(1).max(800).optional(),
  optionB: z.string().trim().min(1).max(800).optional(),
  timePressure: z.boolean().default(false),
});

const duelAnswerSchema = z.object({
  chosenKey: z.enum(['A', 'B']),
  rtMs: z.number().int().min(80).max(180000),
  optionSwitches: z.number().int().min(0).max(200).default(0),
  confidence: z.number().min(0.5).max(1.0).default(0.8),
  rationale: z.string().trim().max(2000).default(''),
});

function parseTagsJson(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((item): item is string => typeof item === 'string');
}

export async function getNeuroWorkspaceState(userId: string) {
  const [trialRows, corpusRows, episodicRows, duelRows, classicEvidence, interviewRoundEvidence] = await Promise.all([
    prisma.calibrationTrial.findMany({ where: { userId }, orderBy: { createdAt: 'asc' } }),
    prisma.corpusSample.findMany({ where: { userId }, orderBy: { createdAt: 'desc' } }),
    prisma.episodicCase.findMany({ where: { userId }, orderBy: { createdAt: 'desc' } }),
    prisma.twinDuelRound.findMany({ where: { userId }, orderBy: { createdAt: 'desc' } }),
    prisma.evidence.findMany({
      where: { userId, sourceType: { in: ['interview', 'shadow', 'decision'] } },
      orderBy: { createdAt: 'desc' },
      take: 12,
    }),
    // Bridge 3 corpus loop: the user's own interview rounds are first-person decision
    // language and therefore legitimate psycholinguistic corpus. High-sensitivity rounds
    // are NEVER mixed in, and exact duplicates of imported corpus samples are skipped.
    prisma.evidence.findMany({
      where: { userId, sourceType: 'interview', sensitivity: { not: 'high' } },
      orderBy: { createdAt: 'desc' },
      take: 30,
    }),
  ]);

  const hasSeedData =
    trialRows.some((r) => r.provenance === 'seed') ||
    corpusRows.some((r) => r.provenance === 'seed') ||
    episodicRows.some((r) => r.provenance === 'seed') ||
    duelRows.some((r) => r.provenance === 'seed');

  const observations: CalibrationTrialObservation[] = trialRows.map((row) => ({
    stimulusId: row.stimulusId,
    paradigm: row.paradigm as ParadigmId,
    chosenKey: (row.chosenKey === 'B' ? 'B' : 'A') as 'A' | 'B',
    rtMs: row.rtMs,
    optionSwitches: row.optionSwitches,
    confidence: row.confidence,
    rewardOutcome: row.rewardOutcome,
    timePressure: row.timePressure,
    createdAt: row.createdAt.toISOString(),
  }));

  const bridgedClassicEpisodes: EpisodicCaseRecord[] = classicEvidence.map((ev) => ({
    id: `ev-${ev.id}`,
    title: `访谈/纠错证据：${ev.quote.slice(0, 24)}`,
    context: `来自 ${ev.sourceType} 模块的历史记录`,
    chosenAction: ev.quote,
    outcomeValence: ev.kind === 'counter' ? -0.8 : 0.8,
    rationale: ev.quote,
    tags: [ev.sourceType, ev.kind],
    sourceType: ev.sourceType === 'shadow' ? 'shadow_edit' : 'interview',
    createdAt: ev.createdAt.toISOString(),
  }));

  const episodicCases: EpisodicCaseRecord[] = [
    ...episodicRows.map((ep) => ({
      id: ep.id,
      title: ep.title,
      context: ep.context,
      chosenAction: ep.chosenAction,
      rejectedAlternative: ep.rejectedAlternative ?? undefined,
      outcomeValence: ep.outcomeValence,
      rationale: ep.rationale,
      tags: parseTagsJson(ep.tags),
      sourceType: (ep.sourceType as EpisodicCaseRecord['sourceType']) ?? 'corpus_import',
      createdAt: ep.createdAt.toISOString(),
    })),
    ...bridgedClassicEpisodes,
  ];

  const revealedDuels = duelRows.filter((d) => d.status === 'revealed' && d.humanChosenKey);

  function parseDuelOptions(raw: unknown): [StructuredOptionSpec, StructuredOptionSpec] | null {
    if (!Array.isArray(raw) || raw.length !== 2) return null;
    const rows = raw as Array<Partial<StructuredOptionSpec>>;
    if (!rows.every((row) => row && typeof row.gain === 'number' && typeof row.loss === 'number' && typeof row.labelNarrative === 'string')) {
      return null;
    }
    return rows as [StructuredOptionSpec, StructuredOptionSpec];
  }

  const evaluatedDuelRecords: EvaluatedDuelRecord[] = revealedDuels.map((d) => {
    const options = parseDuelOptions(d.optionsJson);
    return {
      twinChosenKey: (d.twinChosenKey === 'B' ? 'B' : 'A') as 'A' | 'B',
      baseChosenKey: (d.baseChosenKey === 'B' ? 'B' : 'A') as 'A' | 'B',
      humanChosenKey: (d.humanChosenKey === 'B' ? 'B' : 'A') as 'A' | 'B',
      twinConfidence: d.twinConfidence,
      baseConfidence: d.baseConfidence,
      predictedConflictEntropy: d.conflictEntropy,
      humanRtMs: d.humanRtMs ?? 2500,
      humanConfidence: d.humanConfidence ?? 0.8,
      ...(options ? { options } : {}),
    };
  });

  // Bridge 3 phenotype loop: revealed blind duels are real forced-choice behavioral
  // observations (choice + reaction time + switches + confidence). They are folded
  // into the posterior fit as synthetic stimuli so the 18-parameter phenotype keeps
  // learning from the arena. CAUSAL-SEAL INVARIANT: past duel rows were sealed at
  // creation time and are NEVER recomputed or rewritten — these observations only
  // shape the current dossier and FUTURE sealed predictions.
  const augmentedStimulusMap = new Map(STIMULUS_BY_ID);
  const duelObservations: CalibrationTrialObservation[] = [];
  for (const duel of revealedDuels) {
    const options = parseDuelOptions(duel.optionsJson);
    if (!options) continue;
    const stimulusId = `duel-stim-${duel.id}`;
    augmentedStimulusMap.set(stimulusId, {
      id: stimulusId,
      paradigm: 'risk_loss_ambiguity',
      narrative: { title: duel.title, context: duel.prompt, prompt: duel.prompt },
      laboratory: { title: duel.title, context: duel.prompt, prompt: duel.prompt },
      options,
    });
    duelObservations.push({
      stimulusId,
      paradigm: 'risk_loss_ambiguity',
      chosenKey: (duel.humanChosenKey === 'B' ? 'B' : 'A') as 'A' | 'B',
      rtMs: duel.humanRtMs ?? 2500,
      optionSwitches: duel.humanOptionSwitches ?? 0,
      confidence: duel.humanConfidence ?? 0.8,
      rewardOutcome: null,
      timePressure: false,
      createdAt: (duel.revealedAt ?? duel.createdAt).toISOString(),
    });
  }
  const allObservations = [...observations, ...duelObservations];

  const corpusContents = corpusRows.map((c) => c.content);
  const seenCorpusContent = new Set(corpusContents);
  const bridgedInterviewCorpus = interviewRoundEvidence
    .map((ev) => ev.quote)
    .filter((quote) => quote.trim().length >= 6 && !seenCorpusContent.has(quote));

  const dossier = compileNeuroCognitiveDossier({
    trials: allObservations,
    stimulusById: augmentedStimulusMap,
    corpusSamples: [...corpusContents, ...bridgedInterviewCorpus],
    episodicCases,
    duels: evaluatedDuelRecords,
  });

  const posterior = fitValuationAndControlPosterior(allObservations, augmentedStimulusMap);
  const completedStimulusIds = new Set(observations.map((o) => o.stimulusId));

  const paradigmQueues = PARADIGMS.map((paradigm) => {
    const allInParadigm = CALIBRATION_STIMULI.filter((s) => s.paradigm === paradigm);
    const completedCount = allInParadigm.filter((s) => completedStimulusIds.has(s.id)).length;
    let nextPick = selectNextStimulusByADO(allInParadigm, completedStimulusIds, posterior);
    if (paradigm === 'reversal_volatility') {
      const nextSeq = allInParadigm.find((s) => !completedStimulusIds.has(s.id)) ?? null;
      nextPick = nextSeq
        ? { stimulus: nextSeq, expectedInfoGainBits: 0.52, predictiveProbA: 0.5 }
        : null;
    }
    return {
      paradigm,
      totalCount: allInParadigm.length,
      completedCount,
      nextStimulus: nextPick?.stimulus ?? null,
      expectedInfoGainBits: nextPick?.expectedInfoGainBits ?? 0,
      predictiveProbA: nextPick?.predictiveProbA ?? 0.5,
    };
  });

  // Strict blind-seal hygiene: pending sealed duels NEVER expose twinChosenKey, baseChosenKey, or thoughtTraceJson!
  const activeSealedDuels = duelRows
    .filter((d) => d.status === 'sealed')
    .map((d) => {
      const opts = d.optionsJson as unknown as [StructuredOptionSpec, StructuredOptionSpec];
      return {
        id: d.id,
        templateId: d.templateId,
        title: d.title,
        category: d.category,
        prompt: d.prompt,
        options: opts.map((o) => ({ key: o.key, label: o.labelNarrative })),
        sealHash: d.sealHash,
        sealedAt: d.sealedAt.toISOString(),
        status: 'sealed' as const,
      };
    });

  const revealedDuelHistory = revealedDuels.map((d) => {
    const opts = d.optionsJson as unknown as [StructuredOptionSpec, StructuredOptionSpec];
    return {
      id: d.id,
      templateId: d.templateId,
      title: d.title,
      category: d.category,
      prompt: d.prompt,
      options: opts.map((o) => ({ key: o.key, label: o.labelNarrative })),
      sealHash: d.sealHash,
      sealedAt: d.sealedAt.toISOString(),
      revealedAt: d.revealedAt?.toISOString() ?? d.createdAt.toISOString(),
      provenance: d.provenance,
      twinChosenKey: d.twinChosenKey as 'A' | 'B',
      baseChosenKey: d.baseChosenKey as 'A' | 'B',
      humanChosenKey: d.humanChosenKey as 'A' | 'B',
      twinConfidence: d.twinConfidence,
      baseConfidence: d.baseConfidence,
      predictedRtMs: d.predictedRtMs,
      conflictEntropy: d.conflictEntropy,
      humanRtMs: d.humanRtMs,
      humanOptionSwitches: d.humanOptionSwitches,
      humanConfidence: d.humanConfidence,
      humanRationale: d.humanRationale,
      thoughtTrace: d.thoughtTraceJson as unknown as FiveStageThoughtTrace,
    };
  });

  return {
    hasSeedData,
    dossier,
    paradigmQueues,
    duelTemplates: DUEL_SCENARIO_BANK.map((tpl) => ({
      id: tpl.id,
      title: tpl.title,
      category: tpl.category,
      prompt: tpl.prompt,
      options: tpl.options.map((o) => ({ key: o.key, label: o.labelNarrative })),
    })),
    activeSealedDuels,
    revealedDuelHistory,
    corpusSamples: corpusRows.slice(0, 12).map((c) => ({
      id: c.id,
      title: c.title,
      contentPreview: c.content.slice(0, 180),
      charCount: c.content.length,
      sourceLabel: c.sourceLabel,
      provenance: c.provenance,
      createdAt: c.createdAt.toISOString(),
    })),
    episodicCases: episodicCases.slice(0, 16),
  };
}

export async function submitCalibrationTrial(userId: string, rawInput: unknown) {
  const input = calibrationInputSchema.parse(rawInput);
  const stimulus = STIMULUS_BY_ID.get(input.stimulusId);
  if (!stimulus) throw new Error('Calibration stimulus not found.');

  let rewardOutcome: number | null = null;
  let reversalFeedbackZh: string | null = null;
  if (stimulus.paradigm === 'reversal_volatility' && stimulus.reversalMeta) {
    rewardOutcome = input.chosenKey === 'A' ? stimulus.reversalMeta.rewardA : stimulus.reversalMeta.rewardB;
    reversalFeedbackZh =
      rewardOutcome > 0.5
        ? `本轮正反馈（Reward = +1）：通道 ${input.chosenKey} 产出有效信号（预测误差 δ > 0）。`
        : `本轮零回报（Reward = 0）：通道 ${input.chosenKey} 未产出回报（负预测误差 δ < 0，请判断是偶发噪声还是底层潜规则已反转）。`;
  }

  await prisma.calibrationTrial.create({
    data: {
      userId,
      stimulusId: stimulus.id,
      paradigm: stimulus.paradigm,
      presentationMode: input.presentationMode,
      chosenKey: input.chosenKey,
      rtMs: input.rtMs,
      optionSwitches: input.optionSwitches,
      confidence: input.confidence,
      rewardOutcome,
      timePressure: Boolean(stimulus.timeLimitSec && stimulus.timeLimitSec <= 12),
      provenance: 'human',
    },
  });

  const state = await getNeuroWorkspaceState(userId);
  return {
    rewardOutcome,
    reversalFeedbackZh,
    state,
  };
}

export async function ingestPersonalCorpus(userId: string, rawInput: unknown) {
  const input = corpusInputSchema.parse(rawInput);

  await prisma.corpusSample.create({
    data: {
      userId,
      title: input.title,
      content: input.content,
      sourceLabel: input.sourceLabel,
      sensitivity: input.sensitivity,
      provenance: 'human',
    },
  });

  const profile = analyzePsycholinguisticCorpus([input.content]);
  const createdEpisodes: Array<{ id: string; title: string }> = [];

  if (input.manualEpisode) {
    const ep = await prisma.episodicCase.create({
      data: {
        userId,
        title: input.manualEpisode.title,
        context: input.manualEpisode.context,
        chosenAction: input.manualEpisode.chosenAction,
        rejectedAlternative: input.manualEpisode.rejectedAlternative,
        outcomeValence: input.manualEpisode.outcomeValence,
        rationale: input.manualEpisode.rationale,
        tags: ['手动判例录入'],
        sourceType: 'corpus_import',
        provenance: 'human',
      },
    });
    createdEpisodes.push({ id: ep.id, title: ep.title });
  }

  for (const trace of profile.extractedDecisionTraces.slice(0, 5)) {
    const ep = await prisma.episodicCase.create({
      data: {
        userId,
        title: trace.title,
        context: trace.context,
        chosenAction: trace.chosenAction,
        outcomeValence: 1.0,
        rationale: trace.rationale,
        tags: trace.tags,
        sourceType: 'corpus_import',
        provenance: 'human',
      },
    });
    createdEpisodes.push({ id: ep.id, title: ep.title });
  }

  const state = await getNeuroWorkspaceState(userId);
  return {
    sampleAnalysis: profile,
    createdEpisodesCount: createdEpisodes.length,
    state,
  };
}

function clampNumber(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function sanitizeMappedCoordinates(
  key: 'A' | 'B',
  label: string,
  coords: z.infer<typeof neuroOptionMappingSchema>['optionA'],
): StructuredOptionSpec {
  return {
    key,
    labelNarrative: label,
    labelLaboratory: label,
    gain: clampNumber(coords.gain, 0.1, 4),
    probGain: clampNumber(coords.probGain, 0, 1),
    loss: clampNumber(coords.loss, 0, 4),
    probLoss: clampNumber(coords.probLoss, 0, 1),
    ambiguity: clampNumber(coords.ambiguity, 0, 1),
    delayDays: Math.round(clampNumber(coords.delayDays, 0, 365)),
    reversibility: clampNumber(coords.reversibility, 0, 1),
    sys1Cue: clampNumber(coords.sys1Cue, -1, 1),
  };
}

export interface CustomScenarioMapping {
  options: [StructuredOptionSpec, StructuredOptionSpec];
  mappingSource: 'llm' | 'heuristic';
}

/**
 * Bridge 1: map free-text custom options into neuroeconomic coordinates. When a real
 * external provider is configured (or one is injected for tests), the LLM performs the
 * coordinate mapping; on ANY failure — no key, network error, schema validation error —
 * the function silently falls back to the deterministic keyword heuristic so offline
 * and Mock-driven flows are never blocked.
 */
export async function mapCustomScenarioOptions(
  prompt: string,
  optionAText: string,
  optionBText: string,
  opts: { provider?: ModelProvider } = {},
): Promise<CustomScenarioMapping> {
  const heuristicFallback = (): CustomScenarioMapping => ({
    options: [
      inferOptionSpecFromText('A', optionAText, prompt),
      inferOptionSpecFromText('B', optionBText, prompt),
    ],
    mappingSource: 'heuristic',
  });

  const provider = opts.provider ?? (realProviderConfigured() ? getProvider() : null);
  if (!provider) return heuristicFallback();

  try {
    const mapped = await runStructured(provider, 'neuro_option_mapping', {
      scenarioPrompt: prompt,
      optionA: optionAText,
      optionB: optionBText,
    }, neuroOptionMappingSchema);
    return {
      options: [
        sanitizeMappedCoordinates('A', optionAText, mapped.optionA),
        sanitizeMappedCoordinates('B', optionBText, mapped.optionB),
      ],
      mappingSource: 'llm',
    };
  } catch {
    return heuristicFallback();
  }
}

async function resolveScenarioSpec(rawInput: z.infer<typeof sandboxInputSchema>): Promise<{
  templateId?: string;
  title: string;
  category: string;
  prompt: string;
  options: [StructuredOptionSpec, StructuredOptionSpec];
  timePressure: boolean;
  mappingSource: 'template' | 'llm' | 'heuristic';
}> {
  if (rawInput.templateId) {
    const tpl = DUEL_SCENARIO_BANK.find((item) => item.id === rawInput.templateId);
    if (!tpl) throw new Error('Scenario template not found.');
    return {
      templateId: tpl.id,
      title: tpl.title,
      category: tpl.category,
      prompt: tpl.prompt,
      options: tpl.options,
      timePressure: rawInput.timePressure,
      mappingSource: 'template',
    };
  }
  if (!rawInput.prompt || !rawInput.optionA || !rawInput.optionB) {
    throw new Error('Custom scenario requires prompt, optionA, and optionB.');
  }
  const title = rawInput.title || rawInput.prompt.slice(0, 32);
  const mapped = await mapCustomScenarioOptions(rawInput.prompt, rawInput.optionA, rawInput.optionB);
  return {
    title,
    category: '自定义真实情境推演',
    prompt: rawInput.prompt,
    options: mapped.options,
    timePressure: rawInput.timePressure,
    mappingSource: mapped.mappingSource,
  };
}

/**
 * Bridge 2 loader: project active consolidated canonical rules (M12–M16 memory layer)
 * into compact summaries for deterministic lexical matching inside the twin simulator.
 */
export async function loadCanonicalRuleSummaries(userId: string): Promise<CanonicalRuleSummary[]> {
  const items = await prisma.cognitiveItem.findMany({
    where: {
      userId,
      archivedAt: null,
      supersededById: null,
      status: { notIn: ['rejected', 'expired'] },
    },
    include: {
      evidence: {
        orderBy: { createdAt: 'desc' },
        take: 3,
        include: { evidence: true },
      },
    },
    orderBy: { updatedAt: 'desc' },
    take: 40,
  });

  return items.flatMap((item) => {
    const payload = parseCanonicalRulePayload(item.canonicalRule);
    if (!payload) return [];
    return [{
      id: item.id,
      title: item.title,
      statement: payload.statement,
      primaryTrigger: payload.primaryTrigger,
      primaryAction: payload.primaryAction,
      primaryPolarity: payload.primaryPolarity,
      exceptions: payload.exceptions.map((exception) => ({
        trigger: exception.trigger,
        action: exception.action,
        polarity: exception.polarity,
        triggerConditions: (exception.triggerConditions ?? []).map((condition) => ({
          condition: condition.condition,
          requiredState: condition.requiredState,
        })),
      })),
      evidenceQuotes: item.evidence.slice(0, 3).map((link) => link.evidence.quote.slice(0, 240)),
    }];
  });
}

async function matchCanonicalRulesForSpec(userId: string, spec: { title: string; prompt: string }) {
  const rules = await loadCanonicalRuleSummaries(userId);
  if (!rules.length) return [];
  return matchCanonicalRulesForScenario(`${spec.title} ${spec.prompt}`, rules, 3);
}

export async function simulateTwinSandbox(userId: string, rawInput: unknown) {
  const parsed = sandboxInputSchema.parse(rawInput);
  const spec = await resolveScenarioSpec(parsed);
  const [current, canonicalMatches] = await Promise.all([
    getNeuroWorkspaceState(userId),
    matchCanonicalRulesForSpec(userId, spec),
  ]);
  const trace = simulateFiveStageTwinDecision({
    title: spec.title,
    prompt: spec.prompt,
    options: spec.options,
    latent: current.dossier.latent,
    episodicCases: current.episodicCases,
    canonicalRules: canonicalMatches,
    optionMappingSource: spec.mappingSource,
    calibrationSampleCount: current.dossier.totalCalibrationTrials,
    timePressure: spec.timePressure,
  });
  return { trace, mappingSource: spec.mappingSource };
}

export async function prepareBlindDuel(userId: string, rawInput: unknown) {
  const parsed = sandboxInputSchema.parse(rawInput);
  const spec = await resolveScenarioSpec(parsed);
  const [current, canonicalMatches] = await Promise.all([
    getNeuroWorkspaceState(userId),
    matchCanonicalRulesForSpec(userId, spec),
  ]);

  const trace = simulateFiveStageTwinDecision({
    title: spec.title,
    prompt: spec.prompt,
    options: spec.options,
    latent: current.dossier.latent,
    episodicCases: current.episodicCases,
    canonicalRules: canonicalMatches,
    optionMappingSource: spec.mappingSource,
    calibrationSampleCount: current.dossier.totalCalibrationTrials,
    timePressure: spec.timePressure,
  });

  const duelId = `duel-${randomUUID()}`;
  const sealedAt = new Date();
  const sealedAtIso = sealedAt.toISOString();
  const sealHash = createPredictionSealHash({
    duelId,
    twinChosenKey: trace.stage3Valuation.twinChosenKey,
    baseChosenKey: trace.stage3Valuation.baseChosenKey,
    twinConfidence: trace.stage4ConflictGate.calibratedConfidence,
    predictedRtMs: trace.stage4ConflictGate.predictedRtMs,
    sealedAtIso,
  });
  const baseConfidence = Math.max(trace.stage3Valuation.baseProbA, trace.stage3Valuation.baseProbB);

  await prisma.twinDuelRound.create({
    data: {
      id: duelId,
      userId,
      templateId: spec.templateId ?? null,
      title: spec.title,
      category: spec.category,
      prompt: spec.prompt,
      optionsJson: JSON.parse(JSON.stringify(spec.options)),
      sealHash,
      sealedAt,
      twinChosenKey: trace.stage3Valuation.twinChosenKey,
      baseChosenKey: trace.stage3Valuation.baseChosenKey,
      twinConfidence: trace.stage4ConflictGate.calibratedConfidence,
      baseConfidence,
      predictedRtMs: trace.stage4ConflictGate.predictedRtMs,
      conflictEntropy: trace.stage4ConflictGate.conflictEntropyBits,
      thoughtTraceJson: JSON.parse(JSON.stringify(trace)),
      status: 'sealed',
      provenance: 'human',
    },
  });

  // Crucial invariant: NEVER return twinChosenKey, baseChosenKey, or thoughtTrace before user answers!
  return {
    duel: {
      id: duelId,
      templateId: spec.templateId ?? null,
      title: spec.title,
      category: spec.category,
      prompt: spec.prompt,
      options: spec.options.map((o) => ({ key: o.key, label: o.labelNarrative })),
      sealHash,
      sealedAt: sealedAtIso,
      status: 'sealed' as const,
    },
  };
}

export async function answerBlindDuel(userId: string, duelId: string, rawInput: unknown) {
  const input = duelAnswerSchema.parse(rawInput);
  const roundRow = await prisma.twinDuelRound.findFirst({ where: { id: duelId, userId } });
  if (!roundRow) throw new Error('Duel round not found.');
  if (roundRow.status !== 'sealed') throw new Error('Duel round already revealed.');

  const recomputedSeal = createPredictionSealHash({
    duelId: roundRow.id,
    twinChosenKey: roundRow.twinChosenKey as 'A' | 'B',
    baseChosenKey: roundRow.baseChosenKey as 'A' | 'B',
    twinConfidence: roundRow.twinConfidence,
    predictedRtMs: roundRow.predictedRtMs,
    sealedAtIso: roundRow.sealedAt.toISOString(),
  });
  const sealVerified = recomputedSeal === roundRow.sealHash;

  const opts = roundRow.optionsJson as unknown as [StructuredOptionSpec, StructuredOptionSpec];
  const chosenSpec = input.chosenKey === 'A' ? opts[0] : opts[1];
  const rejectedSpec = input.chosenKey === 'A' ? opts[1] : opts[0];
  const twinHit = roundRow.twinChosenKey === input.chosenKey;
  const baseHit = roundRow.baseChosenKey === input.chosenKey;

  let correctionEvidenceId: string | null = null;
  await prisma.$transaction(async (tx) => {
    await tx.twinDuelRound.update({
      where: { id: roundRow.id },
      data: {
        status: 'revealed',
        humanChosenKey: input.chosenKey,
        humanRtMs: input.rtMs,
        humanOptionSwitches: input.optionSwitches,
        humanConfidence: input.confidence,
        humanRationale: input.rationale || null,
        revealedAt: new Date(),
      },
    });

    await tx.episodicCase.create({
      data: {
        userId,
        title: twinHit ? `盲测印证：${roundRow.title}` : `错题纠偏：${roundRow.title}`,
        context: roundRow.prompt,
        chosenAction: chosenSpec.labelNarrative,
        rejectedAlternative: rejectedSpec.labelNarrative,
        outcomeValence: 1.0,
        rationale:
          input.rationale ||
          (twinHit
            ? `真身盲测与数字孪生预测一致（选择 ${input.chosenKey}）。`
            : `孪生原预测 ${roundRow.twinChosenKey}，真身实际选择 ${input.chosenKey}（纠偏信号已注入海马体判例库）。`),
        tags: [roundRow.category, twinHit ? '盲测命中' : '错题纠偏'],
        sourceType: twinHit ? 'interview' : 'duel_correction',
        provenance: 'human',
      },
    });

    // Bridge 3 duel-correction loop: a mismatch with a human rationale is first-person
    // correction evidence for the semantic memory layer, not just an episodic case.
    if (!twinHit && input.rationale.trim()) {
      const correctionEvidence = await tx.evidence.create({
        data: {
          userId,
          quote: `数字孪生盲测纠偏：在情境「${roundRow.title}」中，数字孪生预测选项 ${roundRow.twinChosenKey}，真身实际选择选项 ${input.chosenKey}（${chosenSpec.labelNarrative}），拒绝 ${rejectedSpec.labelNarrative}。真身理由：${input.rationale}`.slice(0, 2000),
          sourceType: 'decision',
          sourceId: roundRow.id,
          sensitivity: 'low',
          kind: 'counter',
        },
      });
      correctionEvidenceId = correctionEvidence.id;

      // Cold-start guarantee: when the user has no active cognitive items at all,
      // cross-round consolidation would skip (no items to merge into) and the
      // correction would silently die. Seed a minimal evidence-grounded canonical
      // rule directly so the very next similar simulation can already match it;
      // when a real provider is configured, background consolidation later refines
      // this seed into a full-precision canonical rule.
      const activeItemCount = await tx.cognitiveItem.count({
        where: { userId, status: { in: ['hypothesis', 'supported', 'confirmed', 'disputed'] } },
      });
      if (activeItemCount === 0) {
        const triggerText = `${roundRow.title}类决策情境`.slice(0, 240);
        const seedPayload = {
          version: 1,
          ruleKey: `blind-duel-correction-${roundRow.id}`.slice(0, 120),
          statement: `在「${roundRow.title}」类决策情境中，真身纠正了数字孪生的误判：实际倾向${chosenSpec.labelNarrative}`.slice(0, 500),
          primaryTrigger: triggerText,
          primaryAction: chosenSpec.labelNarrative.slice(0, 240),
          primaryPolarity: 'positive',
          exceptions: [],
          exceptionActivation: DEFAULT_EXCEPTION_ACTIVATION,
          boundary: `由盲测擂台纠错冷启动生成，原始理由：${input.rationale}`.slice(0, 500),
        };
        const seedItem = await tx.cognitiveItem.create({
          data: {
            userId,
            title: `盲测纠偏规则：${roundRow.title}`.slice(0, 180),
            description: `数字孪生盲测纠错冷启动种子规则。情境：${roundRow.prompt}。孪生原预测 ${roundRow.twinChosenKey}，真身选择 ${input.chosenKey}（${chosenSpec.labelNarrative}）。真身理由：${input.rationale}`.slice(0, 3900),
            category: 'canonical_rule',
            scope: 'consolidated conditional decision rules',
            status: 'hypothesis',
            confidence: 0.35,
            canonicalRule: JSON.parse(JSON.stringify(seedPayload)),
          },
        });
        await tx.cognitiveItemEvidence.create({
          data: {
            userId,
            cognitiveItemId: seedItem.id,
            evidenceId: correctionEvidence.id,
            polarity: 'support',
            note: 'Blind-duel correction evidence grounding this cold-start seed rule.',
          },
        });
      }
    }
  });

  // Fire-and-forget cross-round consolidation of the correction into canonical memory.
  // Never blocks or fails the reveal response; skipped silently without a real provider.
  if (correctionEvidenceId && realProviderConfigured()) {
    try {
      if (memoryConsolidationEnabled()) {
        const evidenceId = correctionEvidenceId;
        void consolidateUserMemory(userId, evidenceId).catch(() => undefined);
      }
    } catch {
      // Invalid MINDMIRROR_CONSOLIDATION_ENABLED values must not break the reveal path.
    }
  }

  const state = await getNeuroWorkspaceState(userId);
  const revealed = state.revealedDuelHistory.find((d) => d.id === roundRow.id)!;

  return {
    sealVerified,
    twinHit,
    baseHit,
    idiosyncraticWin: twinHit && !baseHit,
    revealed,
    state,
  };
}

export async function resetNeuroData(userId: string, mode: 'seed_only' | 'all_neuro') {
  const whereClause = mode === 'seed_only' ? { userId, provenance: 'seed' } : { userId };
  await prisma.$transaction([
    prisma.calibrationTrial.deleteMany({ where: whereClause }),
    prisma.corpusSample.deleteMany({ where: whereClause }),
    prisma.episodicCase.deleteMany({ where: whereClause }),
    prisma.twinDuelRound.deleteMany({ where: whereClause }),
  ]);
  return getNeuroWorkspaceState(userId);
}

export async function exportNeuroDossierMarkdown(userId: string): Promise<{ markdown: string; filename: string }> {
  const state = await getNeuroWorkspaceState(userId);
  return {
    markdown: renderDossierMarkdown(state.dossier),
    filename: `mindmirror-neuro-cognitive-dossier-${new Date().toISOString().slice(0, 10)}.md`,
  };
}
