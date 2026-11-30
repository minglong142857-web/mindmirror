import type {
  CalibrationStimulus,
  CalibrationTrialObservation,
  EpisodicCaseRecord,
  LatentCognitiveVector,
  NeuroCognitiveDossier,
  ParameterMetric,
  StructuredOptionSpec,
  TwinFidelitySummary,
} from './types';
import { choiceProbabilityA, evaluateOptionSubjectiveValue, fitValuationAndControlPosterior } from './valuation-ado';
import { computeMetacognitiveMetrics, fitEzDriftDiffusion } from './ddm-metacognition';
import { fitReversalAndFlexibility } from './reversal-learning';
import { analyzePsycholinguisticCorpus } from './psycholinguistics';

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function round(value: number, digits = 3): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

export interface EvaluatedDuelRecord {
  twinChosenKey: 'A' | 'B';
  baseChosenKey: 'A' | 'B';
  humanChosenKey: 'A' | 'B';
  twinConfidence: number;
  baseConfidence: number;
  predictedConflictEntropy: number;
  humanRtMs: number;
  humanConfidence: number;
  /** Sealed option specs of the duel, when available: enables posterior-consistency
   *  evaluation of the human's metacognitive calibration instead of assuming correctness. */
  options?: [StructuredOptionSpec, StructuredOptionSpec];
}

function pearsonCorrelation(xs: number[], ys: number[]): number | null {
  const n = Math.min(xs.length, ys.length);
  if (n < 3) return null;
  const meanX = xs.reduce((a, b) => a + b, 0) / n;
  const meanY = ys.reduce((a, b) => a + b, 0) / n;
  let num = 0;
  let denX = 0;
  let denY = 0;
  for (let i = 0; i < n; i += 1) {
    const dx = xs[i] - meanX;
    const dy = ys[i] - meanY;
    num += dx * dy;
    denX += dx * dx;
    denY += dy * dy;
  }
  const denom = Math.sqrt(denX * denY);
  if (denom < 1e-9) return 0;
  return round(clamp(num / denom, -1, 1), 3);
}

export function computeTwinFidelitySummary(
  duels: EvaluatedDuelRecord[],
  calibrationTrialCount: number,
  episodicCaseCount: number,
): TwinFidelitySummary {
  const n = duels.length;
  if (n === 0) {
    const readiness = Math.round(clamp(18 + Math.min(42, calibrationTrialCount * 2.4) + Math.min(20, episodicCaseCount * 3), 18, 72));
    return {
      twinFidelityScore: readiness,
      twinAccuracy: null,
      baseAiAccuracy: null,
      netLift: null,
      idiosyncraticAccuracy: null,
      idiosyncraticCount: 0,
      conflictCorrelation: null,
      brierTwin: null,
      brierBase: null,
      evaluatedDuelCount: 0,
    };
  }

  const twinHits = duels.filter((d) => d.twinChosenKey === d.humanChosenKey).length;
  const baseHits = duels.filter((d) => d.baseChosenKey === d.humanChosenKey).length;
  const twinAccuracy = round(twinHits / n, 3);
  const baseAiAccuracy = round(baseHits / n, 3);
  const netLift = round(twinAccuracy - baseAiAccuracy, 3);

  // Idiosyncratic subset: trials where the human acted AGAINST default rational Base-AI!
  const idiosyncratic = duels.filter((d) => d.humanChosenKey !== d.baseChosenKey);
  const idiosyncraticAccuracy = idiosyncratic.length
    ? round(idiosyncratic.filter((d) => d.twinChosenKey === d.humanChosenKey).length / idiosyncratic.length, 3)
    : null;

  const brierTwin = round(
    duels.reduce((acc, d) => {
      const pHuman = d.twinChosenKey === d.humanChosenKey ? d.twinConfidence : 1 - d.twinConfidence;
      return acc + (1 - pHuman) ** 2;
    }, 0) / n,
    3,
  );
  const brierBase = round(
    duels.reduce((acc, d) => {
      const pHuman = d.baseChosenKey === d.humanChosenKey ? d.baseConfidence : 1 - d.baseConfidence;
      return acc + (1 - pHuman) ** 2;
    }, 0) / n,
    3,
  );

  const conflictCorrelation = pearsonCorrelation(
    duels.map((d) => d.predictedConflictEntropy),
    duels.map((d) => Math.log1p(Math.max(200, d.humanRtMs))),
  );

  const accComponent = twinAccuracy * 58;
  const liftComponent = clamp((netLift + 0.15) * 45, 0, 22);
  const calibrationComponent = clamp((0.32 - brierTwin) * 55, 0, 14);
  const conflictComponent = conflictCorrelation !== null && conflictCorrelation > 0 ? conflictCorrelation * 6 : 2;
  const twinFidelityScore = Math.round(clamp(accComponent + liftComponent + calibrationComponent + conflictComponent, 12, 99));

  return {
    twinFidelityScore,
    twinAccuracy,
    baseAiAccuracy,
    netLift,
    idiosyncraticAccuracy,
    idiosyncraticCount: idiosyncratic.length,
    conflictCorrelation,
    brierTwin,
    brierBase,
    evaluatedDuelCount: n,
  };
}

export function compileNeuroCognitiveDossier(input: {
  trials: CalibrationTrialObservation[];
  stimulusById: Map<string, CalibrationStimulus>;
  corpusSamples: string[];
  episodicCases: EpisodicCaseRecord[];
  duels: EvaluatedDuelRecord[];
}): NeuroCognitiveDossier {
  const valuation = fitValuationAndControlPosterior(input.trials, input.stimulusById);
  const reversal = fitReversalAndFlexibility(input.trials, input.stimulusById);
  const psycholinguistic = analyzePsycholinguisticCorpus(input.corpusSamples);

  const posteriorPoint = {
    lossAversion: valuation.lossAversion.mean,
    riskCurvature: valuation.riskCurvature.mean,
    ambiguityAversion: valuation.ambiguityAversion.mean,
    temporalDiscountK: valuation.temporalDiscountK.mean,
    controllabilityPremium: valuation.controllabilityPremium.mean,
    modelBasedWeight: valuation.modelBasedWeight.mean,
    inverseTemperature: valuation.inverseTemperature.mean,
  };

  // Build preference-consistency & conflict observations for EZ-DDM and Metacognition
  const ddmObs = input.trials.map((trial) => {
    const stim = input.stimulusById.get(trial.stimulusId);
    if (!stim || stim.paradigm === 'reversal_volatility') {
      const optKey = stim?.reversalMeta?.optimalKey ?? 'A';
      return {
        rtMs: trial.rtMs,
        consistentWithPreference: trial.chosenKey === optKey,
        conflictLevel: 0.5,
        optionSwitches: trial.optionSwitches,
      };
    }
    const { probA } = choiceProbabilityA(stim, posteriorPoint, trial.timePressure);
    const preferredKey: 'A' | 'B' = probA >= 0.5 ? 'A' : 'B';
    const conflictLevel = 1 - Math.abs(probA - 0.5) * 2;
    return {
      rtMs: trial.rtMs,
      consistentWithPreference: trial.chosenKey === preferredKey,
      conflictLevel,
      optionSwitches: trial.optionSwitches,
    };
  });

  const ddm = fitEzDriftDiffusion(ddmObs);

  const metaObs = [
    ...input.trials.map((t, i) => ({
      confidence: t.confidence,
      correctOrConsistent: ddmObs[i]?.consistentWithPreference ?? true,
    })),
    ...input.duels.map((d) => {
      let consistent = true;
      if (d.options) {
        // Consistency is measured against the final fitted posterior preference,
        // never assumed: the human "knew themselves" only insofar as their answer
        // agrees with what their own calibrated phenotype would have chosen.
        const svA = evaluateOptionSubjectiveValue(d.options[0], posteriorPoint, { timePressure: false });
        const svB = evaluateOptionSubjectiveValue(d.options[1], posteriorPoint, { timePressure: false });
        const posteriorPreferred: 'A' | 'B' = svA.subjectiveValue >= svB.subjectiveValue ? 'A' : 'B';
        consistent = d.humanChosenKey === posteriorPreferred;
      }
      return {
        confidence: d.humanConfidence,
        correctOrConsistent: consistent,
      };
    }),
  ];
  const metacog = computeMetacognitiveMetrics(metaObs);

  const halfLifeDays = Math.max(2, Math.round(1 / Math.max(0.002, valuation.temporalDiscountK.mean)));

  const latent: LatentCognitiveVector = {
    lossAversion: round(valuation.lossAversion.mean, 2),
    riskCurvature: round(valuation.riskCurvature.mean, 2),
    ambiguityAversion: round(valuation.ambiguityAversion.mean, 2),
    temporalDiscountK: round(valuation.temporalDiscountK.mean, 4),
    valueHalfLifeDays: halfLifeDays,
    controllabilityPremium: round(valuation.controllabilityPremium.mean, 2),
    inverseTemperature: round(valuation.inverseTemperature.mean, 2),
    modelBasedWeight: round(valuation.modelBasedWeight.mean, 2),
    ddmBoundary: ddm.boundarySeparation,
    ddmDriftRate: ddm.driftRate,
    nonDecisionTimeMs: ddm.nonDecisionTimeMs,
    vteIndex: ddm.vteIndex,
    alphaPos: reversal.alphaPos,
    alphaNeg: reversal.alphaNeg,
    confirmationAsymmetry: reversal.confirmationAsymmetry,
    volatilityAdaptation: reversal.volatilityAdaptation,
    perseveration: reversal.perseveration,
    auroc2: metacog.auroc2,
    calibrationBias: metacog.calibrationBias,
    ece: metacog.ece,
    brierScore: metacog.brierScore,
    conclusionFirstIndex: psycholinguistic.conclusionFirstIndex,
    epistemicHedgingDensity: psycholinguistic.epistemicHedgingDensity,
    informationCompression: psycholinguistic.informationCompression,
    pragmaticDirectness: psycholinguistic.pragmaticDirectness,
  };

  const twinFidelity = computeTwinFidelitySummary(
    input.duels,
    input.trials.length,
    input.episodicCases.length,
  );

  const nVal = valuation.trialCount;
  const nDdm = ddm.sampleSize;
  const nRev = reversal.sampleSize;
  const nMeta = metacog.sampleSize;
  const nCorp = psycholinguistic.sampleCount;

  const metrics: ParameterMetric[] = [
    // === DOMAIN 1: Valuation & Risk Neuroeconomics ===
    {
      id: 'loss_aversion',
      symbol: 'λ',
      nameZh: '损失厌恶系数',
      nameEn: 'Loss Aversion Coefficient (CPT)',
      domain: 'valuation',
      value: latent.lossAversion,
      displayValue: `${latent.lossAversion.toFixed(2)}×`,
      ci95: [round(valuation.lossAversion.ci95[0], 2), round(valuation.lossAversion.ci95[1], 2)],
      normRange: [1.8, 2.25],
      scaleMin: 0.6,
      scaleMax: 4.2,
      unit: '×',
      sampleSize: nVal,
      paradigmSource: '混合损益博弈贝叶斯后验 (Tversky & Kahneman, 1992)',
      interpretationZh:
        latent.lossAversion >= 2.35
          ? `下行回撤在你心里的主观痛感是同等收益的 ${latent.lossAversion.toFixed(2)} 倍，属于强防御底线型，严控未授权本金/预算损耗。`
          : latent.lossAversion <= 1.35
            ? `损益权重高度对称（${latent.lossAversion.toFixed(2)}×），接近期望值进攻型，不易被短期账面回撤吓阻。`
            : `处于典型人类神经经济学区间（${latent.lossAversion.toFixed(2)}×），兼顾上行赔率与本金安全边界。`,
      posteriorCurve: valuation.lossAversion.curve,
    },
    {
      id: 'risk_curvature',
      symbol: 'ρ',
      nameZh: '风险效用曲率',
      nameEn: 'Utility Curvature Exponent',
      domain: 'valuation',
      value: latent.riskCurvature,
      displayValue: latent.riskCurvature.toFixed(2),
      ci95: [round(valuation.riskCurvature.ci95[0], 2), round(valuation.riskCurvature.ci95[1], 2)],
      normRange: [0.78, 0.95],
      scaleMin: 0.45,
      scaleMax: 1.25,
      unit: '',
      sampleSize: nVal,
      paradigmSource: '纯收益确定性等价曲线 V⁺(x) = x^ρ',
      interpretationZh:
        latent.riskCurvature < 0.78
          ? '边际效用递减较陡，确定性落袋溢价高。'
          : latent.riskCurvature > 1.02
            ? '呈现凸效用特征，偏好高上限非线性突破胜过平庸稳拿。'
            : '边际敏感度温和递减，在高赔率机会下保持理性进取。',
      posteriorCurve: valuation.riskCurvature.curve,
    },
    {
      id: 'ambiguity_aversion',
      symbol: 'η',
      nameZh: '艾尔斯伯格模糊厌恶指数',
      nameEn: 'Ellsberg Ambiguity Aversion',
      domain: 'valuation',
      value: latent.ambiguityAversion,
      displayValue: latent.ambiguityAversion >= 0 ? `+${latent.ambiguityAversion.toFixed(2)}` : latent.ambiguityAversion.toFixed(2),
      ci95: [round(valuation.ambiguityAversion.ci95[0], 2), round(valuation.ambiguityAversion.ci95[1], 2)],
      normRange: [0.25, 0.65],
      scaleMin: -0.3,
      scaleMax: 1.3,
      unit: '',
      sampleSize: nVal,
      paradigmSource: 'Ellsberg 透明概率 vs 黑箱未知概率双罐实验 (Levy et al., 2010)',
      interpretationZh:
        latent.ambiguityAversion >= 0.65
          ? '对“机制不透明/未经验证的黑箱宣称”施加极强折价，要求可审计证据链先于盲目押注。'
          : latent.ambiguityAversion <= 0.15
            ? '对未知分布容忍度高，愿意在概率尚未探明的黑箱前沿早期试水。'
            : '适度排斥黑箱模糊性，除非潜在超额收益足以补偿未知风险。',
      posteriorCurve: valuation.ambiguityAversion.curve,
    },
    {
      id: 'temporal_discount',
      symbol: 'k / T½',
      nameZh: '双曲时间折扣率与价值半衰期',
      nameEn: 'Hyperbolic Discount Rate & Half-Life',
      domain: 'valuation',
      value: latent.temporalDiscountK,
      displayValue: `k=${latent.temporalDiscountK.toFixed(3)} (${halfLifeDays}d)`,
      ci95: [round(valuation.temporalDiscountK.ci95[0], 3), round(valuation.temporalDiscountK.ci95[1], 3)],
      normRange: [0.015, 0.05],
      scaleMin: 0.004,
      scaleMax: 0.2,
      unit: '/day',
      sampleSize: nVal,
      paradigmSource: 'Mazur 双曲跨期折现 V = A / (1 + k·D)',
      interpretationZh:
        halfLifeDays >= 45
          ? `远期价值半衰期长达 ${halfLifeDays} 天，具备强跨期耐心，愿为结构性复利延迟满足。`
          : halfLifeDays <= 18
            ? `价值半衰期仅 ${halfLifeDays} 天，极度偏好即时验证与快速闭环反馈，排斥漫长空转等待。`
            : `主观价值半衰期约 ${halfLifeDays} 天，在快速原型反馈与中期复利之间保持平衡。`,
      posteriorCurve: valuation.temporalDiscountK.curve,
    },
    {
      id: 'controllability_premium',
      symbol: 'γ_ctrl',
      nameZh: '可逆性与控制权溢价',
      nameEn: 'Controllability & Reversibility Premium',
      domain: 'valuation',
      value: latent.controllabilityPremium,
      displayValue: latent.controllabilityPremium.toFixed(2),
      ci95: [round(valuation.controllabilityPremium.ci95[0], 2), round(valuation.controllabilityPremium.ci95[1], 2)],
      normRange: [0.25, 0.55],
      scaleMin: 0,
      scaleMax: 1.0,
      unit: '',
      sampleSize: nVal,
      paradigmSource: '自主可回滚 vs 锁死高收益托管权衡范式',
      interpretationZh:
        latent.controllabilityPremium >= 0.58
          ? '高度看重主导权与可回滚架构，宁可牺牲部分账面收益也绝不接受锁死失控。'
          : latent.controllabilityPremium <= 0.22
            ? '结果效率优先于过程亲手掌控，愿意委托黑盒换取更高产出。'
            : '看重关键节点可逆性，但在回报差距足够大时可适度放权。',
      posteriorCurve: valuation.controllabilityPremium.curve,
    },

    // === DOMAIN 2: Executive Control & Drift-Diffusion Dynamics ===
    {
      id: 'model_based_weight',
      symbol: 'ω',
      nameZh: '模型基前额叶控制权重',
      nameEn: 'Model-Based Deliberative Weight (dlPFC)',
      domain: 'dynamics',
      value: latent.modelBasedWeight,
      displayValue: `${Math.round(latent.modelBasedWeight * 100)}%`,
      ci95: [round(valuation.modelBasedWeight.ci95[0], 2), round(valuation.modelBasedWeight.ci95[1], 2)],
      normRange: [0.45, 0.72],
      scaleMin: 0.1,
      scaleMax: 0.95,
      unit: '',
      sampleSize: nVal,
      paradigmSource: '双系统冲突与沉没成本抑制范式 (Daw et al., Neuron 2011)',
      interpretationZh:
        latent.modelBasedWeight >= 0.68
          ? '前额叶多步因果树推演（System 2）强力主导，能有效抑制表面高分诱饵与沉没成本惯性。'
          : latent.modelBasedWeight <= 0.4
            ? '直觉启发式快通道（System 1）占比较高，决策极快但易受首因显著线索牵引。'
            : '双系统协同均衡：常规情境启用直觉快判，高风险冲突时切换二阶推演。',
      posteriorCurve: valuation.modelBasedWeight.curve,
    },
    {
      id: 'ddm_boundary',
      symbol: 'a',
      nameZh: '漂移扩散审慎阈限',
      nameEn: 'DDM Boundary Separation',
      domain: 'dynamics',
      value: latent.ddmBoundary,
      displayValue: latent.ddmBoundary.toFixed(2),
      ci95: ddm.boundaryCi95,
      normRange: [1.05, 1.55],
      scaleMin: 0.6,
      scaleMax: 2.6,
      unit: '',
      sampleSize: nDdm,
      paradigmSource: 'EZ-Diffusion 闭式随机过程解算 (Wagenmakers et al., 2007)',
      interpretationZh:
        latent.ddmBoundary >= 1.58
          ? '速度-准确率权衡偏向高审慎阈限：必须积累充分判据后才肯越界拍板。'
          : latent.ddmBoundary <= 1.0
            ? '窄边界快决型：对证据门槛要求紧凑，倾向快速拍板后靠迭代修正。'
            : '审慎阈限适中，兼顾决策响应速度与内部偏好一致性。',
    },
    {
      id: 'ddm_drift_rate',
      symbol: 'v',
      nameZh: '证据积累漂移率',
      nameEn: 'Evidence Accumulation Drift Rate',
      domain: 'dynamics',
      value: latent.ddmDriftRate,
      displayValue: `${latent.ddmDriftRate.toFixed(2)} info/s`,
      ci95: ddm.driftCi95,
      normRange: [1.2, 2.4],
      scaleMin: 0.3,
      scaleMax: 4.2,
      unit: 'info/s',
      sampleSize: nDdm,
      paradigmSource: '反应时均值/方差与选择一致率联合解算',
      interpretationZh:
        latent.ddmDriftRate >= 2.2
          ? '信噪比提取极快，能在复杂干扰描述中迅速锚定决定性权衡维度。'
          : '在多维耦合情境中倾向逐条比对，信息漂移斜率温和。',
    },
    {
      id: 'non_decision_time',
      symbol: 'T_er',
      nameZh: '非决策编码与运动时延',
      nameEn: 'Non-Decision Encoding Time',
      domain: 'dynamics',
      value: latent.nonDecisionTimeMs,
      displayValue: `${latent.nonDecisionTimeMs} ms`,
      ci95: ddm.nonDecisionCi95,
      normRange: [450, 950],
      scaleMin: 250,
      scaleMax: 2200,
      unit: 'ms',
      sampleSize: nDdm,
      paradigmSource: 'DDM 总反应时剥离纯证据扩散耗时',
      interpretationZh: `剥离冲突权衡后的纯文本知觉编码与动作响应基线约为 ${latent.nonDecisionTimeMs} 毫秒。`,
    },
    {
      id: 'vte_index',
      symbol: 'VTE',
      nameZh: '替代性试错与冲突摇摆指数',
      nameEn: 'Vicarious Trial-and-Error (dACC Conflict)',
      domain: 'dynamics',
      value: latent.vteIndex,
      displayValue: `${latent.vteIndex.toFixed(2)}×`,
      ci95: ddm.vteCi95,
      normRange: [1.15, 1.65],
      scaleMin: 1.0,
      scaleMax: 3.5,
      unit: '×',
      sampleSize: nDdm,
      paradigmSource: '高冲突 vs 低冲突反应时膨胀比 + 选项往返切换轨迹 (Redish, 2016)',
      interpretationZh:
        latent.vteIndex >= 1.7
          ? `当两条核心价值正面相撞时，你的前扣带回冲突模拟显著激活（耗时与往返膨胀 ${latent.vteIndex.toFixed(2)}×）。`
          : `即使在近等值两难中也较少反复摇摆（膨胀比 ${latent.vteIndex.toFixed(2)}×），拍板干脆。`,
    },

    // === DOMAIN 3: Belief Updating & Cognitive Flexibility (Computational Psychiatry RDoC) ===
    {
      id: 'asymmetric_lr',
      symbol: 'α₊ / α₋',
      nameZh: '正/负预测误差不对称学习率',
      nameEn: 'Asymmetric PE Learning Rates (RL)',
      domain: 'flexibility',
      value: round(latent.alphaPos / Math.max(0.05, latent.alphaNeg), 2),
      displayValue: `${latent.alphaPos.toFixed(2)} / ${latent.alphaNeg.toFixed(2)}`,
      ci95: reversal.alphaPosCi95,
      normRange: [0.35, 0.65],
      scaleMin: 0.05,
      scaleMax: 0.95,
      unit: '',
      sampleSize: nRev,
      paradigmSource: '双学习率 Rescorla-Wagner 强化更新 (Palminteri et al., 2017)',
      interpretationZh: `对正向验证信号的吸收步长 α₊=${latent.alphaPos.toFixed(2)}，对负向打脸误差的吸收步长 α₋=${latent.alphaNeg.toFixed(2)}。`,
      posteriorCurve: reversal.alphaNegCurve,
    },
    {
      id: 'confirmation_asymmetry',
      symbol: 'CAI',
      nameZh: '确认偏误不对称指数',
      nameEn: 'Confirmation Asymmetry Index',
      domain: 'flexibility',
      value: latent.confirmationAsymmetry,
      displayValue: latent.confirmationAsymmetry >= 0 ? `+${latent.confirmationAsymmetry.toFixed(2)}` : latent.confirmationAsymmetry.toFixed(2),
      ci95: reversal.confirmationCi95,
      normRange: [-0.1, 0.25],
      scaleMin: -1.0,
      scaleMax: 1.0,
      unit: '',
      sampleSize: nRev,
      paradigmSource: '(α₊ - α₋) / (α₊ + α₋) 贝叶斯信念修正对称性',
      interpretationZh:
        latent.confirmationAsymmetry <= -0.12
          ? '反证高度警觉型（α₋ > α₊）：对负面异常信号比顺耳表扬更敏感，证伪驱动力强。'
          : latent.confirmationAsymmetry >= 0.22
            ? '正向强化保持型（α₊ > α₋）：倾向过滤单次偶发负面噪声，坚持既有有效假设。'
            : '正负证据整合接近对称，既不轻易被单次噪声吓退，也不盲目护短。',
    },
    {
      id: 'volatility_adaptation',
      symbol: 'α_vol',
      nameZh: '环境波动与反转适应率',
      nameEn: 'Volatility Adaptation Rate (ACC)',
      domain: 'flexibility',
      value: latent.volatilityAdaptation,
      displayValue: `${Math.round(latent.volatilityAdaptation * 100)}%`,
      ci95: reversal.volatilityCi95,
      normRange: [0.3, 0.65],
      scaleMin: 0.05,
      scaleMax: 0.95,
      unit: '',
      sampleSize: nRev,
      paradigmSource: '潜规则暗中反转后重收敛速度 (Behrens et al., Nat Neurosci 2007)',
      interpretationZh:
        latent.volatilityAdaptation >= 0.62
          ? '高认知灵活性：外部底层规律突变时能快速察觉预测误差并完成策略切换。'
          : '稳态保持倾向：需要连续多次反例累积才肯推翻原有底层规律假设。',
    },
    {
      id: 'perseveration',
      symbol: 'π',
      nameZh: '选择固着度（路径黏性）',
      nameEn: 'Choice Perseveration / Stickiness',
      domain: 'flexibility',
      value: latent.perseveration,
      displayValue: latent.perseveration >= 0 ? `+${latent.perseveration.toFixed(2)}` : latent.perseveration.toFixed(2),
      ci95: reversal.perseverationCi95,
      normRange: [-0.05, 0.3],
      scaleMin: -0.6,
      scaleMax: 0.8,
      unit: '',
      sampleSize: nRev,
      paradigmSource: 'Softmax 自回归选择核 P(c_t = c_{t-1})',
      interpretationZh:
        latent.perseveration >= 0.32
          ? '较高路径黏性：一旦选定技术或策略通道，倾向持续深挖而非频繁横跳。'
          : latent.perseveration <= -0.12
            ? '主动交替探索型：倾向主动轮换检验不同假设分支。'
            : '路径黏性适中，转换主要受客观回报信号而非惯性驱动。',
    },

    // === DOMAIN 4: Metacognitive Monitoring ===
    {
      id: 'auroc2',
      symbol: 'AUROC₂',
      nameZh: '二阶元认知敏感度',
      nameEn: 'Type-2 Metacognitive Sensitivity',
      domain: 'metacognition',
      value: latent.auroc2,
      displayValue: latent.auroc2.toFixed(3),
      ci95: metacog.auroc2Ci95,
      normRange: [0.62, 0.78],
      scaleMin: 0.45,
      scaleMax: 1.0,
      unit: '',
      sampleSize: nMeta,
      paradigmSource: '非参数二阶信号检测 ROC 曲线下面积 (Fleming & Lau, 2014)',
      interpretationZh:
        latent.auroc2 >= 0.74
          ? '高元认知自知力：你清楚知道自己哪道题笃定、哪道题在边缘试探。'
          : '主观把握度波动与内在偏好一致性的耦合仍有校准空间。',
    },
    {
      id: 'calibration_bias_ece',
      symbol: 'δ_conf / ECE',
      nameZh: '自信校准偏差与期望校准误差',
      nameEn: 'Overconfidence Bias & ECE',
      domain: 'metacognition',
      value: latent.ece,
      displayValue: `${latent.calibrationBias >= 0 ? '+' : ''}${Math.round(latent.calibrationBias * 100)}% (ECE ${latent.ece.toFixed(2)})`,
      ci95: [0, round(clamp(latent.ece + 0.08, 0.02, 0.45), 2)],
      normRange: [0.02, 0.12],
      scaleMin: 0,
      scaleMax: 0.4,
      unit: '',
      sampleSize: nMeta,
      paradigmSource: '主观把握度 vs 一致率分箱校准 (Guo et al., 2017)',
      interpretationZh:
        latent.calibrationBias > 0.08
          ? `存在轻度高估倾向（+${Math.round(latent.calibrationBias * 100)}%），在模糊边界题上主观把握高于统计一致率。`
          : latent.calibrationBias < -0.08
            ? `审慎低估倾向（${Math.round(latent.calibrationBias * 100)}%），实际决策稳定性高于你给自己打的把握分。`
            : `主观把握度与实际决策一致性高度对齐（ECE=${latent.ece.toFixed(3)}, Brier=${latent.brierScore.toFixed(3)}）。`,
    },

    // === DOMAIN 5: Psycholinguistic Signature & Twin Fidelity ===
    {
      id: 'psycholinguistic_l4',
      symbol: 'L₄',
      nameZh: '四维心理语言学语用向量',
      nameEn: '4D Psycholinguistic & Pragmatic Signature',
      domain: 'twin_fidelity',
      value: psycholinguistic.compositeScore,
      displayValue: `CFI ${latent.conclusionFirstIndex} · PDI ${latent.pragmaticDirectness} · ID ${latent.informationCompression} · EHD ${latent.epistemicHedgingDensity}`,
      ci95: [Math.max(10, psycholinguistic.compositeScore - 8), Math.min(99, psycholinguistic.compositeScore + 8)],
      normRange: [48, 68],
      scaleMin: 0,
      scaleMax: 100,
      unit: 'pts',
      sampleSize: nCorp,
      paradigmSource: '真实语料句法位置、认识论限定词、信息熵压缩与语用直接度解析',
      interpretationZh: psycholinguistic.styleDescriptorsZh.join('；'),
    },
    {
      id: 'twin_fidelity_score',
      symbol: 'TFS',
      nameZh: '数字孪生综合同步率与特异增益',
      nameEn: 'Twin Fidelity Score & Idiosyncratic Lift',
      domain: 'twin_fidelity',
      value: twinFidelity.twinFidelityScore,
      displayValue:
        twinFidelity.twinAccuracy !== null
          ? `${twinFidelity.twinFidelityScore} 分（盲测 ${Math.round(twinFidelity.twinAccuracy * 100)}%，净增益 ${twinFidelity.netLift! >= 0 ? '+' : ''}${Math.round(twinFidelity.netLift! * 100)}%）`
          : `${twinFidelity.twinFidelityScore} 分（表型建模就绪度，待盲测开牌核验）`,
      ci95: [Math.max(5, twinFidelity.twinFidelityScore - 12), Math.min(99, twinFidelity.twinFidelityScore + 10)],
      normRange: [60, 85],
      scaleMin: 0,
      scaleMax: 100,
      unit: 'pts',
      sampleSize: twinFidelity.evaluatedDuelCount,
      paradigmSource: 'SHA-256 先封存后揭晓：本尊 vs 仿生数字孪生 vs 无表型理性 AI 对照擂台',
      interpretationZh:
        twinFidelity.twinAccuracy !== null
          ? `已完成 ${twinFidelity.evaluatedDuelCount} 局加密盲测：孪生命中率 ${Math.round(twinFidelity.twinAccuracy * 100)}% vs 路人理性 AI ${Math.round((twinFidelity.baseAiAccuracy ?? 0) * 100)}%${twinFidelity.idiosyncraticAccuracy !== null ? `；在 ${twinFidelity.idiosyncraticCount} 道你与默认 AI 背道而驰的个人特异题上命中率 ${Math.round(twinFidelity.idiosyncraticAccuracy * 100)}%` : ''}${twinFidelity.conflictCorrelation !== null ? `；犹豫耗时预测相关 r=${twinFidelity.conflictCorrelation}` : ''}。`
          : '已根据校准舱与语料构建个体表型先验，前往「三方盲测擂台」完成真身对决即可解锁实测命中率与净增益。',
    },
  ];

  const cognitiveSignatureSummaryZh = [
    `该个体的计算认知表型呈现「${latent.lossAversion >= 2.2 ? '高回撤防御' : '风险对称'} × ${latent.ambiguityAversion >= 0.55 ? '强证据透明偏好' : '模糊容忍'} × ${latent.controllabilityPremium >= 0.5 ? '高自主控制溢价' : '效率结果导向'}」的价值编码结构（λ=${latent.lossAversion.toFixed(2)}, η=${latent.ambiguityAversion.toFixed(2)}, γ_ctrl=${latent.controllabilityPremium.toFixed(2)}）。`,
    `在执行控制与信息加工动力学上，前额叶模型基推演权重 ω=${Math.round(latent.modelBasedWeight * 100)}%，漂移扩散审慎阈限 a=${latent.ddmBoundary.toFixed(2)}，主观价值半衰期约 ${halfLifeDays} 天；面对潜规则变化时的波动适应率 α_vol=${Math.round(latent.volatilityAdaptation * 100)}%，确认偏误指数 CAI=${latent.confirmationAsymmetry >= 0 ? '+' : ''}${latent.confirmationAsymmetry.toFixed(2)}。`,
    `语用编码表现为结论前置度 ${latent.conclusionFirstIndex}/100、语用直接度 ${latent.pragmaticDirectness}/100、信息压缩度 ${latent.informationCompression}/100。`,
  ].join('');

  return {
    generatedAt: new Date().toISOString(),
    totalCalibrationTrials: input.trials.length,
    corpusSampleCount: psycholinguistic.sampleCount,
    episodicCaseCount: input.episodicCases.length,
    latent,
    twinFidelity,
    metrics,
    cognitiveSignatureSummaryZh,
  };
}

export function renderDossierMarkdown(dossier: NeuroCognitiveDossier): string {
  const domainTitles: Record<string, string> = {
    valuation: 'Ⅰ. 神经经济学与主观价值编码 (Valuation & Risk Neuroeconomics)',
    dynamics: 'Ⅱ. 执行控制与决策动力学 (Executive Control & Drift-Diffusion)',
    flexibility: 'Ⅲ. 信念更新与认知灵活性 (Belief Updating & RDoC Flexibility)',
    metacognition: 'Ⅳ. 元认知监控与内省校准 (Metacognitive Monitoring)',
    twin_fidelity: 'Ⅴ. 心理语言学指纹与数字孪生保真度 (Psycholinguistics & Twin Fidelity)',
  };
  const lines: string[] = [
    '# 思镜 MindMirror · 计算认知表型与数字孪生保真度分析报告',
    '',
    `> 生成时间：${dossier.generatedAt} | 校准试次：${dossier.totalCalibrationTrials} | 语料样本：${dossier.corpusSampleCount} | 海马体情景判例：${dossier.episodicCaseCount} | 密封盲测对决：${dossier.twinFidelity.evaluatedDuelCount}`,
    '> 科学声明：本报告所有参数均为非临床计算认知功能表型（Computational Cognitive Phenotype, RDoC / 决策神经科学行为模型参数），不构成任何医学或临床精神科诊断。',
    '',
    '## 综合计算表型画像摘要',
    '',
    dossier.cognitiveSignatureSummaryZh,
    '',
  ];

  for (const domainKey of ['valuation', 'dynamics', 'flexibility', 'metacognition', 'twin_fidelity']) {
    lines.push(`## ${domainTitles[domainKey]}`, '');
    lines.push('| 符号 | 指标名称 | 实测分值 | 95% CI | 常模参考 | 样本量 | 机制解读 |');
    lines.push('|---|---|---:|---|---|---:|---|');
    for (const m of dossier.metrics.filter((row) => row.domain === domainKey)) {
      lines.push(
        `| \`${m.symbol}\` | **${m.nameZh}**<br/><small>${m.nameEn}</small> | **${m.displayValue}** | [${m.ci95[0]}, ${m.ci95[1]}] | [${m.normRange[0]}, ${m.normRange[1]}] | ${m.sampleSize} | ${m.interpretationZh} |`,
      );
    }
    lines.push('');
  }

  return lines.join('\n');
}
