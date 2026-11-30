import { describe, expect, it } from 'vitest';
import {
  CALIBRATION_STIMULI,
  DUEL_SCENARIO_BANK,
  STIMULUS_BY_ID,
  analyzePsycholinguisticCorpus,
  choiceProbabilityA,
  compileNeuroCognitiveDossier,
  computeMetacognitiveMetrics,
  createPredictionSealHash,
  fitEzDriftDiffusion,
  fitReversalAndFlexibility,
  fitValuationAndControlPosterior,
  renderDossierMarkdown,
  selectNextStimulusByADO,
  simulateFiveStageTwinDecision,
  type CalibrationTrialObservation,
} from '../../core/neuro-cognition';

describe('neuro-cognition mathematical engine', () => {
  it('recovers distinct CPT loss aversion, ambiguity aversion, discounting, and control posteriors', () => {
    const cautiousTrials: CalibrationTrialObservation[] = [
      { stimulusId: 'rla-01', paradigm: 'risk_loss_ambiguity', chosenKey: 'B', rtMs: 3200, optionSwitches: 1, confidence: 0.85 },
      { stimulusId: 'rla-02', paradigm: 'risk_loss_ambiguity', chosenKey: 'B', rtMs: 3800, optionSwitches: 2, confidence: 0.80 },
      { stimulusId: 'rla-03', paradigm: 'risk_loss_ambiguity', chosenKey: 'B', rtMs: 4100, optionSwitches: 1, confidence: 0.78 },
      { stimulusId: 'rla-05', paradigm: 'risk_loss_ambiguity', chosenKey: 'B', rtMs: 2600, optionSwitches: 0, confidence: 0.92 },
      { stimulusId: 'rla-06', paradigm: 'risk_loss_ambiguity', chosenKey: 'B', rtMs: 2900, optionSwitches: 0, confidence: 0.90 },
      { stimulusId: 'itc-01', paradigm: 'intertemporal_control', chosenKey: 'A', rtMs: 2700, optionSwitches: 0, confidence: 0.86 },
      { stimulusId: 'itc-02', paradigm: 'intertemporal_control', chosenKey: 'A', rtMs: 3000, optionSwitches: 1, confidence: 0.84 },
      { stimulusId: 'itc-03', paradigm: 'intertemporal_control', chosenKey: 'A', rtMs: 2200, optionSwitches: 0, confidence: 0.95 },
      { stimulusId: 'itc-04', paradigm: 'intertemporal_control', chosenKey: 'A', rtMs: 2400, optionSwitches: 0, confidence: 0.93 },
      { stimulusId: 'dsc-01', paradigm: 'dual_system_conflict', chosenKey: 'A', rtMs: 4200, optionSwitches: 1, confidence: 0.82, timePressure: true },
      { stimulusId: 'dsc-02', paradigm: 'dual_system_conflict', chosenKey: 'A', rtMs: 3100, optionSwitches: 0, confidence: 0.88 },
    ];

    const boldImpatientTrials: CalibrationTrialObservation[] = cautiousTrials.map((t) => ({
      ...t,
      chosenKey: t.paradigm === 'risk_loss_ambiguity' ? 'A' : 'B',
    }));

    const cautiousPost = fitValuationAndControlPosterior(cautiousTrials, STIMULUS_BY_ID);
    const boldPost = fitValuationAndControlPosterior(boldImpatientTrials, STIMULUS_BY_ID);

    expect(cautiousPost.lossAversion.mean).toBeGreaterThan(boldPost.lossAversion.mean + 0.7);
    expect(cautiousPost.ambiguityAversion.mean).toBeGreaterThan(boldPost.ambiguityAversion.mean + 0.35);
    expect(cautiousPost.controllabilityPremium.mean).toBeGreaterThan(boldPost.controllabilityPremium.mean + 0.25);
    expect(cautiousPost.temporalDiscountK.mean).toBeLessThan(boldPost.temporalDiscountK.mean);
    expect(cautiousPost.modelBasedWeight.mean).toBeGreaterThan(boldPost.modelBasedWeight.mean + 0.15);
  });

  it('selects maximum expected-information-gain stimuli via Bayesian ADO', () => {
    const emptyPosterior = fitValuationAndControlPosterior([], STIMULUS_BY_ID);
    const rlaCandidates = CALIBRATION_STIMULI.filter((s) => s.paradigm === 'risk_loss_ambiguity');
    const firstPick = selectNextStimulusByADO(rlaCandidates, new Set(), emptyPosterior);
    expect(firstPick).not.toBeNull();
    expect(firstPick!.expectedInfoGainBits).toBeGreaterThan(0);

    const completed = new Set([firstPick!.stimulus.id]);
    const secondPick = selectNextStimulusByADO(rlaCandidates, completed, emptyPosterior);
    expect(secondPick).not.toBeNull();
    expect(secondPick!.stimulus.id).not.toBe(firstPick!.stimulus.id);
  });

  it('computes EZ-DDM caution boundary, VTE hesitation inflation, and Type-2 metacognitive AUROC2', () => {
    const cautiousHighVte = fitEzDriftDiffusion([
      { rtMs: 2100, consistentWithPreference: true, conflictLevel: 0.15, optionSwitches: 0 },
      { rtMs: 2300, consistentWithPreference: true, conflictLevel: 0.20, optionSwitches: 0 },
      { rtMs: 5800, consistentWithPreference: true, conflictLevel: 0.88, optionSwitches: 3 },
      { rtMs: 6400, consistentWithPreference: true, conflictLevel: 0.92, optionSwitches: 4 },
      { rtMs: 2500, consistentWithPreference: true, conflictLevel: 0.25, optionSwitches: 0 },
      { rtMs: 5200, consistentWithPreference: false, conflictLevel: 0.85, optionSwitches: 2 },
    ]);
    const impulsiveLowVte = fitEzDriftDiffusion([
      { rtMs: 900, consistentWithPreference: true, conflictLevel: 0.15, optionSwitches: 0 },
      { rtMs: 980, consistentWithPreference: false, conflictLevel: 0.20, optionSwitches: 0 },
      { rtMs: 1050, consistentWithPreference: true, conflictLevel: 0.88, optionSwitches: 0 },
      { rtMs: 1020, consistentWithPreference: false, conflictLevel: 0.92, optionSwitches: 0 },
      { rtMs: 950, consistentWithPreference: true, conflictLevel: 0.25, optionSwitches: 0 },
      { rtMs: 1100, consistentWithPreference: true, conflictLevel: 0.85, optionSwitches: 0 },
    ]);

    expect(cautiousHighVte.vteIndex).toBeGreaterThan(impulsiveLowVte.vteIndex + 0.5);
    expect(cautiousHighVte.boundarySeparation).toBeGreaterThan(impulsiveLowVte.boundarySeparation);

    const calibratedMeta = computeMetacognitiveMetrics([
      { confidence: 0.95, correctOrConsistent: true },
      { confidence: 0.90, correctOrConsistent: true },
      { confidence: 0.88, correctOrConsistent: true },
      { confidence: 0.55, correctOrConsistent: false },
      { confidence: 0.52, correctOrConsistent: false },
    ]);
    const blindMeta = computeMetacognitiveMetrics([
      { confidence: 0.95, correctOrConsistent: false },
      { confidence: 0.92, correctOrConsistent: false },
      { confidence: 0.55, correctOrConsistent: true },
      { confidence: 0.52, correctOrConsistent: true },
      { confidence: 0.90, correctOrConsistent: false },
    ]);
    expect(calibratedMeta.auroc2).toBeGreaterThan(0.75);
    expect(calibratedMeta.auroc2).toBeGreaterThan(blindMeta.auroc2 + 0.25);
  });

  it('distinguishes flexible reversal learners from perseverative agents', () => {
    const flexible: CalibrationTrialObservation[] = [
      { stimulusId: 'rev-01', paradigm: 'reversal_volatility', chosenKey: 'A', rtMs: 1400, optionSwitches: 0, confidence: 0.65, rewardOutcome: 1 },
      { stimulusId: 'rev-02', paradigm: 'reversal_volatility', chosenKey: 'A', rtMs: 1200, optionSwitches: 0, confidence: 0.78, rewardOutcome: 1 },
      { stimulusId: 'rev-03', paradigm: 'reversal_volatility', chosenKey: 'A', rtMs: 1300, optionSwitches: 0, confidence: 0.80, rewardOutcome: 0 },
      { stimulusId: 'rev-04', paradigm: 'reversal_volatility', chosenKey: 'A', rtMs: 1500, optionSwitches: 0, confidence: 0.72, rewardOutcome: 1 },
      { stimulusId: 'rev-05', paradigm: 'reversal_volatility', chosenKey: 'A', rtMs: 1300, optionSwitches: 0, confidence: 0.80, rewardOutcome: 0 },
      { stimulusId: 'rev-06', paradigm: 'reversal_volatility', chosenKey: 'B', rtMs: 2100, optionSwitches: 1, confidence: 0.68, rewardOutcome: 1 },
      { stimulusId: 'rev-07', paradigm: 'reversal_volatility', chosenKey: 'B', rtMs: 1350, optionSwitches: 0, confidence: 0.84, rewardOutcome: 1 },
      { stimulusId: 'rev-08', paradigm: 'reversal_volatility', chosenKey: 'B', rtMs: 1200, optionSwitches: 0, confidence: 0.90, rewardOutcome: 1 },
    ];
    const perseverative: CalibrationTrialObservation[] = flexible.map((step) => ({
      ...step,
      chosenKey: 'A',
      rewardOutcome: STIMULUS_BY_ID.get(step.stimulusId)!.reversalMeta!.rewardA,
    }));

    const flexFit = fitReversalAndFlexibility(flexible, STIMULUS_BY_ID);
    const persFit = fitReversalAndFlexibility(perseverative, STIMULUS_BY_ID);

    expect(flexFit.volatilityAdaptation).toBeGreaterThan(persFit.volatilityAdaptation + 0.25);
    expect(persFit.perseveration).toBeGreaterThan(flexFit.perseveration + 0.15);
  });

  it('extracts 4D psycholinguistic vector and decision traces from real Chinese directives', () => {
    const directCorpus = [
      '结论：立刻停掉合成跑榜，不要再烧无意义 token。调用任何收费接口前，必须先报出模型、参数和准确费用，等我回复确认后再提交。',
      '直接说重点：拒绝空话和粉饰，负结果原样汇报，所有分值必须由真实数学模型算出。',
    ];
    const cushionedCorpus = [
      '在讨论这个问题之前，首先我们来看看大家都非常关心的背景哈，辛苦啦，如果方便的话也许我们可以稍微考虑一下下呢呀。',
      '老实说我觉得众所周知可能大概也许差不多都可以吧哈哈，小小建议供参考哈。',
    ];

    const direct = analyzePsycholinguisticCorpus(directCorpus);
    const cushioned = analyzePsycholinguisticCorpus(cushionedCorpus);

    expect(direct.conclusionFirstIndex).toBeGreaterThan(cushioned.conclusionFirstIndex + 20);
    expect(direct.pragmaticDirectness).toBeGreaterThan(cushioned.pragmaticDirectness + 25);
    expect(direct.extractedDecisionTraces.length).toBeGreaterThanOrEqual(1);
  });

  it('produces idiosyncratic divergence between Personalized Twin and Homo Economicus Base-AI and compiles all 18 metrics', () => {
    const trials: CalibrationTrialObservation[] = [
      { stimulusId: 'rla-01', paradigm: 'risk_loss_ambiguity', chosenKey: 'B', rtMs: 2800, optionSwitches: 0, confidence: 0.85 },
      { stimulusId: 'rla-02', paradigm: 'risk_loss_ambiguity', chosenKey: 'B', rtMs: 3100, optionSwitches: 1, confidence: 0.82 },
      { stimulusId: 'rla-05', paradigm: 'risk_loss_ambiguity', chosenKey: 'B', rtMs: 2400, optionSwitches: 0, confidence: 0.94 },
      { stimulusId: 'rla-06', paradigm: 'risk_loss_ambiguity', chosenKey: 'B', rtMs: 2500, optionSwitches: 0, confidence: 0.92 },
      { stimulusId: 'itc-03', paradigm: 'intertemporal_control', chosenKey: 'A', rtMs: 2200, optionSwitches: 0, confidence: 0.95 },
      { stimulusId: 'itc-04', paradigm: 'intertemporal_control', chosenKey: 'A', rtMs: 2300, optionSwitches: 0, confidence: 0.94 },
      { stimulusId: 'dsc-01', paradigm: 'dual_system_conflict', chosenKey: 'A', rtMs: 3900, optionSwitches: 1, confidence: 0.84, timePressure: true },
      { stimulusId: 'rev-01', paradigm: 'reversal_volatility', chosenKey: 'A', rtMs: 1400, optionSwitches: 0, confidence: 0.7, rewardOutcome: 1 },
      { stimulusId: 'rev-05', paradigm: 'reversal_volatility', chosenKey: 'A', rtMs: 1500, optionSwitches: 0, confidence: 0.75, rewardOutcome: 0 },
      { stimulusId: 'rev-06', paradigm: 'reversal_volatility', chosenKey: 'B', rtMs: 2000, optionSwitches: 1, confidence: 0.78, rewardOutcome: 1 },
    ];
    const corpus = [
      '先说结论：调用任何收费接口前，必须先报出准确费用，等我确认后再提交；严禁不可审计的黑箱假数据。',
    ];
    const episodic = [
      {
        id: 'ep-1',
        title: '收费接口硬门控原则',
        context: '夜间自动脚本与外部计费 API 调用',
        chosenAction: '设死精确费用硬门控，宁可暂停等确认也绝不未确认扣费，锁死本地可解释与控制权',
        outcomeValence: 1,
        rationale: '厌恶黑箱失控与未授权扣费',
        tags: ['成本与风险边界', '控制权'],
        sourceType: 'corpus_import' as const,
      },
    ];

    const preDossier = compileNeuroCognitiveDossier({
      trials,
      stimulusById: STIMULUS_BY_ID,
      corpusSamples: corpus,
      episodicCases: episodic,
      duels: [],
    });

    expect(preDossier.metrics).toHaveLength(18);
    expect(choiceProbabilityA(CALIBRATION_STIMULI[0], preDossier.latent).probA).toBeGreaterThanOrEqual(0);

    const blackboxDuel = DUEL_SCENARIO_BANK[0];
    const trace = simulateFiveStageTwinDecision({
      title: blackboxDuel.title,
      prompt: blackboxDuel.prompt,
      options: blackboxDuel.options,
      latent: preDossier.latent,
      episodicCases: episodic,
      calibrationSampleCount: trials.length,
    });

    expect(trace.stage3Valuation.baseChosenKey).toBe('A');
    expect(trace.stage3Valuation.twinChosenKey).toBe('B');
    expect(trace.stage3Valuation.idiosyncraticDivergence).toBe(true);
    expect(trace.stage5PragmaticMonologue.innerMonologueZh).toContain('本地可审计开源方案');

    const seal = createPredictionSealHash({
      duelId: 'duel-test-1',
      twinChosenKey: trace.stage3Valuation.twinChosenKey,
      baseChosenKey: trace.stage3Valuation.baseChosenKey,
      twinConfidence: trace.stage4ConflictGate.calibratedConfidence,
      predictedRtMs: trace.stage4ConflictGate.predictedRtMs,
      sealedAtIso: '2026-11-29T10:00:00.000Z',
    });
    expect(seal).toMatch(/^[a-f0-9]{64}$/);

    const postDossier = compileNeuroCognitiveDossier({
      trials,
      stimulusById: STIMULUS_BY_ID,
      corpusSamples: corpus,
      episodicCases: episodic,
      duels: [
        {
          twinChosenKey: 'B',
          baseChosenKey: 'A',
          humanChosenKey: 'B',
          twinConfidence: 0.84,
          baseConfidence: 0.76,
          predictedConflictEntropy: 0.42,
          humanRtMs: 2400,
          humanConfidence: 0.9,
        },
        {
          twinChosenKey: 'B',
          baseChosenKey: 'A',
          humanChosenKey: 'B',
          twinConfidence: 0.88,
          baseConfidence: 0.72,
          predictedConflictEntropy: 0.35,
          humanRtMs: 2100,
          humanConfidence: 0.92,
        },
        {
          twinChosenKey: 'A',
          baseChosenKey: 'A',
          humanChosenKey: 'A',
          twinConfidence: 0.66,
          baseConfidence: 0.7,
          predictedConflictEntropy: 0.89,
          humanRtMs: 6200,
          humanConfidence: 0.65,
        },
      ],
    });

    expect(postDossier.twinFidelity.twinAccuracy).toBe(1);
    expect(postDossier.twinFidelity.baseAiAccuracy).toBeCloseTo(0.333, 2);
    expect(postDossier.twinFidelity.idiosyncraticAccuracy).toBe(1);
    expect(postDossier.twinFidelity.conflictCorrelation).toBeGreaterThan(0.8);

    const md = renderDossierMarkdown(postDossier);
    expect(md).toContain('损失厌恶系数');
    expect(md).toContain('AUROC₂');
    expect(md).toContain('TFS');
  });
});
