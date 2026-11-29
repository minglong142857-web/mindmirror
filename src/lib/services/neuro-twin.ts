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
  renderDossierMarkdown,
  selectNextStimulusByADO,
  simulateFiveStageTwinDecision,
  type CalibrationTrialObservation,
  type EpisodicCaseRecord,
  type EvaluatedDuelRecord,
  type FiveStageThoughtTrace,
  type ParadigmId,
  type StructuredOptionSpec,
} from '../../../core/neuro-cognition';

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
  const [trialRows, corpusRows, episodicRows, duelRows, classicEvidence] = await Promise.all([
    prisma.calibrationTrial.findMany({ where: { userId }, orderBy: { createdAt: 'asc' } }),
    prisma.corpusSample.findMany({ where: { userId }, orderBy: { createdAt: 'desc' } }),
    prisma.episodicCase.findMany({ where: { userId }, orderBy: { createdAt: 'desc' } }),
    prisma.twinDuelRound.findMany({ where: { userId }, orderBy: { createdAt: 'desc' } }),
    prisma.evidence.findMany({
      where: { userId, sourceType: { in: ['interview', 'shadow', 'decision'] } },
      orderBy: { createdAt: 'desc' },
      take: 12,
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
  const evaluatedDuelRecords: EvaluatedDuelRecord[] = revealedDuels.map((d) => ({
    twinChosenKey: (d.twinChosenKey === 'B' ? 'B' : 'A') as 'A' | 'B',
    baseChosenKey: (d.baseChosenKey === 'B' ? 'B' : 'A') as 'A' | 'B',
    humanChosenKey: (d.humanChosenKey === 'B' ? 'B' : 'A') as 'A' | 'B',
    twinConfidence: d.twinConfidence,
    baseConfidence: d.baseConfidence,
    predictedConflictEntropy: d.conflictEntropy,
    humanRtMs: d.humanRtMs ?? 2500,
    humanConfidence: d.humanConfidence ?? 0.8,
  }));

  const dossier = compileNeuroCognitiveDossier({
    trials: observations,
    stimulusById: STIMULUS_BY_ID,
    corpusSamples: corpusRows.map((c) => c.content),
    episodicCases,
    duels: evaluatedDuelRecords,
  });

  const posterior = fitValuationAndControlPosterior(observations, STIMULUS_BY_ID);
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

function resolveScenarioSpec(rawInput: z.infer<typeof sandboxInputSchema>): {
  templateId?: string;
  title: string;
  category: string;
  prompt: string;
  options: [StructuredOptionSpec, StructuredOptionSpec];
  timePressure: boolean;
} {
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
    };
  }
  if (!rawInput.prompt || !rawInput.optionA || !rawInput.optionB) {
    throw new Error('Custom scenario requires prompt, optionA, and optionB.');
  }
  const title = rawInput.title || rawInput.prompt.slice(0, 32);
  return {
    title,
    category: '自定义真实情境推演',
    prompt: rawInput.prompt,
    options: [
      inferOptionSpecFromText('A', rawInput.optionA, rawInput.prompt),
      inferOptionSpecFromText('B', rawInput.optionB, rawInput.prompt),
    ],
    timePressure: rawInput.timePressure,
  };
}

export async function simulateTwinSandbox(userId: string, rawInput: unknown) {
  const parsed = sandboxInputSchema.parse(rawInput);
  const spec = resolveScenarioSpec(parsed);
  const current = await getNeuroWorkspaceState(userId);
  const trace = simulateFiveStageTwinDecision({
    title: spec.title,
    prompt: spec.prompt,
    options: spec.options,
    latent: current.dossier.latent,
    episodicCases: current.episodicCases,
    calibrationSampleCount: current.dossier.totalCalibrationTrials,
    timePressure: spec.timePressure,
  });
  return { trace };
}

export async function prepareBlindDuel(userId: string, rawInput: unknown) {
  const parsed = sandboxInputSchema.parse(rawInput);
  const spec = resolveScenarioSpec(parsed);
  const current = await getNeuroWorkspaceState(userId);

  const trace = simulateFiveStageTwinDecision({
    title: spec.title,
    prompt: spec.prompt,
    options: spec.options,
    latent: current.dossier.latent,
    episodicCases: current.episodicCases,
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
  });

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
