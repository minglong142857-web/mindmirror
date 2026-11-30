import { createHash } from 'node:crypto';
import type {
  EpisodicCaseRecord,
  LatentCognitiveVector,
  StructuredOptionSpec,
} from './types';
import { HOMO_ECONOMICUS_LATENT } from './types';
import {
  binaryEntropyBits,
  evaluateOptionSubjectiveValue,
  sigmoid,
  type OptionValuationBreakdown,
} from './valuation-ado';
import { tokenizeBilingual } from './text-tokens';
import {
  classifyRuleConstraintMode,
  computeActionAlignment,
  evaluateExceptionActivation,
  type CanonicalRuleMatch,
  type RuleConstraintMode,
} from './canonical-rules';

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function round(value: number, digits = 3): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

export interface RetrievedEpisodicMatch {
  episode: EpisodicCaseRecord;
  resonanceScore: number;
  somaticPullKey: 'A' | 'B' | 'neutral';
  somaticDeltaA: number;
  matchedTerms: string[];
}

export function retrieveEpisodicCases(
  queryText: string,
  optionAText: string,
  optionBText: string,
  cases: EpisodicCaseRecord[],
  topK = 4,
): RetrievedEpisodicMatch[] {
  if (!cases.length) return [];
  const queryTokens = new Set(tokenizeBilingual(queryText));
  const optATokens = new Set(tokenizeBilingual(optionAText));
  const optBTokens = new Set(tokenizeBilingual(optionBText));

  const scored = cases.map((ep): RetrievedEpisodicMatch => {
    const epTokens = tokenizeBilingual(`${ep.title} ${ep.context} ${ep.chosenAction} ${ep.rationale} ${ep.tags.join(' ')}`);
    const matched = Array.from(new Set(epTokens.filter((tok) => queryTokens.has(tok) || optATokens.has(tok) || optBTokens.has(tok))));
    const baseOverlap = matched.length / Math.max(4, Math.sqrt(epTokens.length * Math.max(1, queryTokens.size)));

    const actionTokens = tokenizeBilingual(`${ep.chosenAction} ${ep.rationale}`);
    const overlapA = actionTokens.filter((t) => optATokens.has(t)).length;
    const overlapB = actionTokens.filter((t) => optBTokens.has(t)).length;

    let somaticPullKey: 'A' | 'B' | 'neutral' = 'neutral';
    let somaticDeltaA = 0;
    const valenceSign = ep.outcomeValence >= 0 ? 1 : -1;
    if (overlapA > overlapB) {
      somaticPullKey = valenceSign > 0 ? 'A' : 'B';
      somaticDeltaA = 0.22 * valenceSign * Math.min(1, (overlapA - overlapB) / 3);
    } else if (overlapB > overlapA) {
      somaticPullKey = valenceSign > 0 ? 'B' : 'A';
      somaticDeltaA = -0.22 * valenceSign * Math.min(1, (overlapB - overlapA) / 3);
    }

    const sourceBoost = ep.sourceType === 'duel_correction' ? 1.35 : ep.sourceType === 'corpus_import' ? 1.15 : 1.0;
    return {
      episode: ep,
      resonanceScore: round(clamp(baseOverlap * sourceBoost * 2.2, 0, 1), 3),
      somaticPullKey,
      somaticDeltaA: round(somaticDeltaA, 3),
      matchedTerms: matched.slice(0, 6),
    };
  });

  return scored
    .filter((row) => row.resonanceScore > 0.04 || Math.abs(row.somaticDeltaA) > 0.02)
    .sort((a, b) => b.resonanceScore - a.resonanceScore)
    .slice(0, topK);
}

/**
 * Automatically maps any custom free-text option into normalized neuroeconomic coordinates
 * when explicit structured option specs are not provided.
 */
export function inferOptionSpecFromText(key: 'A' | 'B', optionText: string, scenarioText: string): StructuredOptionSpec {
  const combined = `${optionText} ${scenarioText}`;
  const isBoldHighUpside = /冲|翻倍|高上限|激进|黑箱|闭源|全自动|放权|扩预算|立刻发|高收益|大胆|all-in|aggressive|broad|fast|maxim/i.test(optionText);
  const isSafeReversible = /可控|可逆|回滚|确认|门控|验证|开源|稳健|保底|拆穿|诚实|本机|审计|小步|reversible|verified|audit|control|local|confirm/i.test(optionText);
  const hasAmbiguity = /未知|黑箱|不透明|闭源|未经验证|未复现|模糊|赌|opaque|unknown|unverified|black-box/i.test(optionText);
  const hasLossRisk = /亏损|超支|返工|风险|反噬|报废|崩|摩擦|代价|loss|risk|burn|break/i.test(optionText);
  const hasDelay = /等待|两周|21\s*天|30\s*天|90\s*天|慢|沉淀|延迟|重构|weeks|days|later|delay/i.test(optionText);
  const isImmediate = /立刻|今天|当场|48\s*小时|马上|即刻|第一句|直接|immediately|today|now/i.test(optionText);

  let delayDays = 2;
  if (hasDelay) {
    const dayMatch = combined.match(/(\d+)\s*天/);
    delayDays = dayMatch ? clamp(Number(dayMatch[1]), 3, 120) : 14;
  } else if (isImmediate) {
    delayDays = 0;
  }

  return {
    key,
    labelNarrative: optionText,
    labelLaboratory: optionText,
    gain: isBoldHighUpside ? 2.15 : isSafeReversible ? 1.55 : 1.7,
    probGain: isSafeReversible ? 0.88 : isBoldHighUpside ? 0.66 : 0.75,
    loss: isBoldHighUpside || hasLossRisk ? 1.05 : 0.18,
    probLoss: isBoldHighUpside || hasLossRisk ? 0.34 : 0.12,
    ambiguity: hasAmbiguity ? 0.82 : isSafeReversible ? 0.05 : 0.22,
    delayDays,
    reversibility: isSafeReversible ? 0.94 : isBoldHighUpside ? 0.2 : 0.55,
    sys1Cue: isBoldHighUpside || isImmediate ? 0.42 : -0.12,
  };
}

export interface CanonicalRuleTraceEntry {
  ruleId: string;
  title: string;
  score: number;
  matchedTerms: string[];
  primaryCoverage: number;
}

export type TwinDrivingSource = 'canonical_rule' | 'phenotype' | 'hybrid';

export interface CanonicalRulePullBreakdown {
  ruleId: string;
  ruleTitle: string;
  matchScore: number;
  actionSource: 'primary' | 'exception';
  polarity: 'positive' | 'negative';
  constraintMode: RuleConstraintMode;
  alignedKey: 'A' | 'B';
  alignmentStrength: number;
  deltaA: number;
  summaryZh: string;
}

export interface FiveStageThoughtTrace {
  scenarioTitle: string;
  scenarioPrompt: string;
  options: [StructuredOptionSpec, StructuredOptionSpec];
  optionMappingSource?: 'llm' | 'heuristic' | 'template';
  stage1Hippocampal: {
    retrievedCases: RetrievedEpisodicMatch[];
    totalSomaticDeltaA: number;
    summaryZh: string;
    matchedCanonicalRules?: CanonicalRuleTraceEntry[];
  };
  stage2DualProcess: {
    effectiveOmega: number;
    system1PreferredKey: 'A' | 'B';
    system2PreferredKey: 'A' | 'B';
    systemsInConflict: boolean;
    summaryZh: string;
  };
  stage3Valuation: {
    twinOptionA: OptionValuationBreakdown;
    twinOptionB: OptionValuationBreakdown;
    baseOptionA: OptionValuationBreakdown;
    baseOptionB: OptionValuationBreakdown;
    twinNetSvA: number;
    twinNetSvB: number;
    twinProbA: number;
    twinProbB: number;
    baseProbA: number;
    baseProbB: number;
    twinChosenKey: 'A' | 'B';
    baseChosenKey: 'A' | 'B';
    idiosyncraticDivergence: boolean;
    divergenceDriversZh: string[];
    rulePull?: CanonicalRulePullBreakdown | null;
    drivingSource?: TwinDrivingSource;
  };
  stage4ConflictGate: {
    conflictEntropyBits: number;
    valueConflictIndex: number;
    predictedRtMs: number;
    predictedHesitationMultiplier: number;
    calibratedConfidence: number;
    shouldProbeOrAbstain: boolean;
    activeProbeQuestionZh: string | null;
    summaryZh: string;
  };
  stage5PragmaticMonologue: {
    twinChoiceLabel: string;
    baseAiChoiceLabel: string;
    innerMonologueZh: string;
    baseAiRationaleZh: string;
    appliedStyleVector: {
      conclusionFirstIndex: number;
      epistemicHedgingDensity: number;
      informationCompression: number;
      pragmaticDirectness: number;
    };
  };
}

const RULE_PULL_SCORE_THRESHOLD = 0.3;
// Positive rules are the user's own explicit behavioral commitments: they are
// strong priors meant to dominate everyday phenotype-level preference gaps
// (typically 0.3–0.9). They remain compensable in principle — an extreme utility
// asymmetry can still overturn a mere preference — unlike hard vetoes, which no
// upside may buy out.
const SOFT_PRIOR_MAX_DELTA = 0.85;
const HARD_VETO_MAX_DELTA = 1.65;
// Match scores saturate at 0.5 for hard vetoes: once the scenario clearly matches
// the rule trigger, the veto applies at full strength rather than scaling linearly
// with lexical coverage. Weak matches still grade down so spurious low-coverage
// hits cannot slam the decision.
const HARD_VETO_SCORE_SATURATION = 0.5;

export function simulateFiveStageTwinDecision(input: {
  title: string;
  prompt: string;
  options: [StructuredOptionSpec, StructuredOptionSpec];
  latent: LatentCognitiveVector;
  episodicCases: EpisodicCaseRecord[];
  canonicalRules?: CanonicalRuleMatch[];
  optionMappingSource?: 'llm' | 'heuristic' | 'template';
  calibrationSampleCount?: number;
  timePressure?: boolean;
}): FiveStageThoughtTrace {
  const [optA, optB] = input.options;
  const { latent } = input;
  const scenarioText = `${input.title} ${input.prompt}`;

  // Stage 1: Hippocampal Episodic Pattern Completion & Somatic Marker + Canonical Semantic-Rule Recall
  const retrievedCases = retrieveEpisodicCases(
    scenarioText,
    optA.labelNarrative,
    optB.labelNarrative,
    input.episodicCases,
    4,
  );
  const totalSomaticDeltaA = clamp(
    retrievedCases.reduce((sum, item) => sum + item.somaticDeltaA * item.resonanceScore, 0),
    -0.55,
    0.55,
  );
  const matchedCanonical = input.canonicalRules ?? [];
  const matchedCanonicalRules: CanonicalRuleTraceEntry[] = matchedCanonical.map((match) => ({
    ruleId: match.rule.id,
    title: match.rule.title,
    score: match.score,
    matchedTerms: match.matchedTerms,
    primaryCoverage: match.primaryCoverage,
  }));
  const episodicSummaryZh = retrievedCases.length
    ? `唤醒 ${retrievedCases.length} 条高共振个人情景判例（最高共振度 ${Math.round(retrievedCases[0].resonanceScore * 100)}%），躯体标记净偏移 ΔSV_somatic = ${totalSomaticDeltaA >= 0 ? '+' : ''}${round(totalSomaticDeltaA, 3)}（偏向选项 ${totalSomaticDeltaA >= 0 ? 'A' : 'B'}）。`
    : '海马体情景库暂无高相似历史判例，完全交由前额叶参数模型（θ_user）推演。';
  const canonicalSummaryZh = matchedCanonicalRules.length
    ? `跨轮语义规则层命中 ${matchedCanonicalRules.length} 条 canonical 条件规则（最高触发共振 ${Math.round(matchedCanonicalRules[0].score * 100)}%：「${matchedCanonicalRules[0].title}」）。`
    : '';
  const stage1SummaryZh = `${episodicSummaryZh}${canonicalSummaryZh}`;

  // Stage 2 & 3: Dual-Process Arbitration + vmPFC Prospect/Ambiguity/Discount Valuation
  const twinOptionA = evaluateOptionSubjectiveValue(optA, latent, { timePressure: input.timePressure });
  const twinOptionB = evaluateOptionSubjectiveValue(optB, latent, { timePressure: input.timePressure });
  const baseOptionA = evaluateOptionSubjectiveValue(optA, HOMO_ECONOMICUS_LATENT, { timePressure: false });
  const baseOptionB = evaluateOptionSubjectiveValue(optB, HOMO_ECONOMICUS_LATENT, { timePressure: false });

  const system1PreferredKey: 'A' | 'B' = optA.sys1Cue >= optB.sys1Cue ? 'A' : 'B';
  const system2PreferredKey: 'A' | 'B' = twinOptionA.modelBasedUtility >= twinOptionB.modelBasedUtility ? 'A' : 'B';
  const systemsInConflict = system1PreferredKey !== system2PreferredKey;

  // Canonical rule-prior pull: the top lexically matched consolidated rule bends subjective value
  // toward the option whose text better matches the rule's operative action. Exception actions
  // govern only when every trigger condition is affirmatively present in the scenario text;
  // partial (uncertain) exception presence produces NO pull, mirroring the canonical gate.
  let rulePull: CanonicalRulePullBreakdown | null = null;
  let ruleDeltaA = 0;
  const topRuleMatch = matchedCanonical.find((match) => match.score >= RULE_PULL_SCORE_THRESHOLD);
  if (topRuleMatch) {
    const exceptionStates = topRuleMatch.rule.exceptions.map((exception) => ({
      exception,
      state: evaluateExceptionActivation(exception, scenarioText),
    }));
    const activeException = exceptionStates.find((row) => row.state === 'active');
    const hasUncertainException = !activeException && exceptionStates.some((row) => row.state === 'uncertain');
    if (!hasUncertainException) {
      const operativeAction = activeException ? activeException.exception.action : topRuleMatch.rule.primaryAction;
      const operativePolarity = activeException ? activeException.exception.polarity : topRuleMatch.rule.primaryPolarity;
      const operativeTrigger = activeException ? activeException.exception.trigger : topRuleMatch.rule.primaryTrigger;
      const constraintMode = classifyRuleConstraintMode({
        action: operativeAction,
        polarity: operativePolarity,
        trigger: operativeTrigger,
        source: activeException ? 'exception' : 'primary',
      });
      const alignment = computeActionAlignment(operativeAction, optA.labelNarrative, optB.labelNarrative);
      if (alignment.direction !== 'neutral' && alignment.strength > 0) {
        // Hard vetoes are near-lexicographic red lines: they must outweigh the
        // phenotype utility gap (typically 0.6–1.2) so that账面收益 cannot buy out
        // a prohibition. Soft priors stay compensable — upside can legitimately
        // overturn a mere preference. Both grade down with match/alignment confidence.
        const cap = constraintMode === 'hard_veto' ? HARD_VETO_MAX_DELTA : SOFT_PRIOR_MAX_DELTA;
        const scoreGain =
          constraintMode === 'hard_veto'
            ? clamp(topRuleMatch.score / HARD_VETO_SCORE_SATURATION, 0, 1)
            : topRuleMatch.score;
        const magnitude = cap * scoreGain * alignment.strength;
        let directionSign = alignment.direction === 'A' ? 1 : -1;
        if (operativePolarity === 'negative') directionSign *= -1;
        ruleDeltaA = round(clamp(directionSign * magnitude, -cap, cap), 3);
        const pulledKey: 'A' | 'B' = ruleDeltaA >= 0 ? 'A' : 'B';
        rulePull = {
          ruleId: topRuleMatch.rule.id,
          ruleTitle: topRuleMatch.rule.title,
          matchScore: topRuleMatch.score,
          actionSource: activeException ? 'exception' : 'primary',
          polarity: operativePolarity,
          constraintMode,
          alignedKey: alignment.direction,
          alignmentStrength: alignment.strength,
          deltaA: ruleDeltaA,
          summaryZh: constraintMode === 'hard_veto'
            ? `canonical 硬红线「${topRuleMatch.rule.title}」（${activeException ? '例外条款' : '主规则'}·${operativePolarity === 'positive' ? '正向指令' : '负向禁令'}）触发字典序否决，压制选项 ${pulledKey === 'A' ? 'B' : 'A'} 的账面收益诱惑`
            : `canonical 规则「${topRuleMatch.rule.title}」（${activeException ? '例外条款' : '主规则'}·${operativePolarity === 'positive' ? '正向偏好' : '负向回避'}）经词汇对齐拉向选项 ${pulledKey}`,
        };
      }
    }
  }

  const noRuleNetSvA = twinOptionA.subjectiveValue + totalSomaticDeltaA * 0.5;
  const noRuleNetSvB = twinOptionB.subjectiveValue - totalSomaticDeltaA * 0.5;
  const noRuleChosenKey: 'A' | 'B' = noRuleNetSvA - noRuleNetSvB >= 0 ? 'A' : 'B';

  const twinNetSvA = round(noRuleNetSvA + ruleDeltaA * 0.5);
  const twinNetSvB = round(noRuleNetSvB - ruleDeltaA * 0.5);
  const deltaTwin = twinNetSvA - twinNetSvB;
  const deltaBase = baseOptionA.subjectiveValue - baseOptionB.subjectiveValue;

  const twinProbA = round(sigmoid(clamp(latent.inverseTemperature, 0.8, 6.0) * deltaTwin), 4);
  const twinProbB = round(1 - twinProbA, 4);
  const baseProbA = round(sigmoid(3.6 * deltaBase), 4);
  const baseProbB = round(1 - baseProbA, 4);

  const twinChosenKey: 'A' | 'B' = twinProbA >= 0.5 ? 'A' : 'B';
  const baseChosenKey: 'A' | 'B' = baseProbA >= 0.5 ? 'A' : 'B';
  const idiosyncraticDivergence = twinChosenKey !== baseChosenKey;

  const drivingSource: TwinDrivingSource = ruleDeltaA !== 0
    ? (twinChosenKey !== noRuleChosenKey ? 'canonical_rule' : 'hybrid')
    : 'phenotype';

  const divergenceDriversZh: string[] = [];
  if (rulePull) {
    divergenceDriversZh.push(
      rulePull.constraintMode === 'hard_veto'
        ? `跨轮语义硬红线：「${rulePull.ruleTitle}」${rulePull.actionSource === 'exception' ? '例外条款经肯定性条件校验激活' : '主规则禁令'}触发字典序否决，对选项 ${rulePull.deltaA >= 0 ? 'A' : 'B'} 施加 ΔSV_rule = ${rulePull.deltaA >= 0 ? '+' : ''}${rulePull.deltaA} 的压制性偏置（触发共振 ${Math.round(rulePull.matchScore * 100)}%，动作对齐强度 ${rulePull.alignmentStrength}；账面收益无法收买该红线）`
        : `跨轮语义规则先验：「${rulePull.ruleTitle}」${rulePull.actionSource === 'exception' ? '例外条款经肯定性条件校验激活' : '主规则'}对选项 ${rulePull.deltaA >= 0 ? 'A' : 'B'} 施加 ΔSV_rule = ${rulePull.deltaA >= 0 ? '+' : ''}${rulePull.deltaA} 的有界可补偿拉力（触发共振 ${Math.round(rulePull.matchScore * 100)}%，动作对齐强度 ${rulePull.alignmentStrength}）`,
    );
  }
  if (Math.abs((twinOptionA.lossPenalty - twinOptionB.lossPenalty) - (baseOptionA.lossPenalty - baseOptionB.lossPenalty)) > 0.12) {
    divergenceDriversZh.push(`个体损失厌恶系数 λ=${round(latent.lossAversion, 2)} 显著放大了下行回撤权重`);
  }
  if (Math.abs(twinOptionA.ambiguityAdjustment - twinOptionB.ambiguityAdjustment) > 0.08) {
    divergenceDriversZh.push(`艾尔斯伯格模糊厌恶 η=${round(latent.ambiguityAversion, 2)} 对黑箱不确定项施加了认识论折价`);
  }
  if (Math.abs((twinOptionA.controlBonus - twinOptionB.controlBonus) - (baseOptionA.controlBonus - baseOptionB.controlBonus)) > 0.1) {
    divergenceDriversZh.push(`控制权与可逆性溢价 γ_ctrl=${round(latent.controllabilityPremium, 2)} 抬高了可回滚方案的主观效用`);
  }
  if (Math.abs(twinOptionA.discountFactor - twinOptionB.discountFactor) > 0.12) {
    divergenceDriversZh.push(`双曲时间折扣 k=${round(latent.temporalDiscountK, 3)}（半衰期 ${latent.valueHalfLifeDays} 天）重塑了远期收益现值`);
  }
  if (Math.abs(totalSomaticDeltaA) > 0.06 && retrievedCases[0]) {
    divergenceDriversZh.push(`历史情景躯体标记（「${retrievedCases[0].episode.title}」）提供了经验纠偏拉力`);
  }
  if (!divergenceDriversZh.length) {
    divergenceDriversZh.push(`前额叶模型基权重 ω=${round(twinOptionA.effectiveOmega, 2)} 主导了净期望效用排序`);
  }

  // Stage 4: dACC Conflict Monitor & Drift-Diffusion Hesitation Predictor
  const conflictEntropyBits = round(binaryEntropyBits(twinProbA), 3);
  const valueConflictIndex = round(clamp(1 - Math.abs(twinProbA - 0.5) * 2, 0, 1), 3);
  const baseDecisionMs = (latent.ddmBoundary / Math.max(0.4, latent.ddmDriftRate)) * 1850;
  const predictedHesitationMultiplier = round(1 + valueConflictIndex * (latent.vteIndex - 0.85), 2);
  const predictedRtMs = Math.round(clamp(latent.nonDecisionTimeMs + baseDecisionMs * predictedHesitationMultiplier, 900, 18000));

  const winningProb = Math.max(twinProbA, twinProbB);
  const sampleMaturity = clamp(((input.calibrationSampleCount ?? 8) + input.episodicCases.length) / 14, 0.55, 1.0);
  const calibratedConfidence = round(clamp(0.5 + (winningProb - 0.5) * sampleMaturity, 0.51, 0.96), 3);
  const shouldProbeOrAbstain = conflictEntropyBits >= 0.94 || calibratedConfidence < 0.57;
  const activeProbeQuestionZh = shouldProbeOrAbstain
    ? `当前两项主观效用高度胶着（ΔSV=${round(Math.abs(deltaTwin), 2)}, 冲突熵 H=${conflictEntropyBits} bit）：若失败后果在 24 小时内可完全无损回滚，你会立即切换选择吗？`
    : null;

  const stage2SummaryZh = systemsInConflict
    ? `双系统发生拉扯：纹状体快通道（System 1）受即时显著线索吸引偏向 ${system1PreferredKey}，而背外侧前额叶慢通道（System 2）推演偏向 ${system2PreferredKey}；按你的实测控制权重 ω=${round(twinOptionA.effectiveOmega, 2)} 进行仲裁。`
    : `双系统方向一致：快直觉通道与前额叶因果推演均指向选项 ${system2PreferredKey}（有效控制权重 ω=${round(twinOptionA.effectiveOmega, 2)}）。`;

  const stage4SummaryZh = conflictEntropyBits >= 0.82
    ? `dACC 检测到高价值冲突（H=${conflictEntropyBits} bit），预计你会经历明显犹豫摇摆（预测反应时约 ${round(predictedRtMs / 1000, 1)}s，膨胀 ${predictedHesitationMultiplier}x）。`
    : `dACC 冲突熵较低（H=${conflictEntropyBits} bit），效用优势清晰，预计你会果断拍板（预测反应时约 ${round(predictedRtMs / 1000, 1)}s）。`;

  // Stage 5: Psycholinguistic Monologue Synthesis styled by (CFI, EHD, ID, PDI)
  const twinChoiceSpec = twinChosenKey === 'A' ? optA : optB;
  const baseChoiceSpec = baseChosenKey === 'A' ? optA : optB;
  const twinChoiceLabel = twinChoiceSpec.labelNarrative;
  const baseAiChoiceLabel = baseChoiceSpec.labelNarrative;

  const highDirect = latent.pragmaticDirectness >= 68;
  const conclusionFirst = latent.conclusionFirstIndex >= 65;
  const highHedge = latent.epistemicHedgingDensity >= 55;

  const hedgePhrase = highHedge
    ? `（在当前已知边界下把握约 ${Math.round(calibratedConfidence * 100)}%，${conflictEntropyBits > 0.8 ? '存在一定权衡张力' : '除非出现新反证'}）`
    : '';
  const memoryClause = retrievedCases[0]
    ? `参照过往判例「${retrievedCases[0].episode.title}」留下的经验边界，`
    : '';
  const coreReason = divergenceDriversZh.slice(0, 2).join('；');

  let innerMonologueZh: string;
  if (conclusionFirst) {
    innerMonologueZh = highDirect
      ? `直接定：选「${twinChoiceLabel}」${hedgePhrase}。${memoryClause}${coreReason}，另一边的账面数字抵不过这个硬约束。`
      : `倾向于选「${twinChoiceLabel}」${hedgePhrase}。核心考量是：${memoryClause}${coreReason}。`;
  } else {
    innerMonologueZh = `先看两边代价结构：${memoryClause}${coreReason}。综合折算下来（SV=${twinChosenKey === 'A' ? twinNetSvA : twinNetSvB} vs ${twinChosenKey === 'A' ? twinNetSvB : twinNetSvA}），最终落在「${twinChoiceLabel}」${hedgePhrase}。`;
  }

  const baseAiRationaleZh = `默认理性基线（λ=1.0, η=0, 无个人判例）按教科书期望值最大化计算，认为「${baseAiChoiceLabel}」线性净期望更高（SV_base=${round(Math.max(baseOptionA.subjectiveValue, baseOptionB.subjectiveValue), 2)}）。`;

  return {
    scenarioTitle: input.title,
    scenarioPrompt: input.prompt,
    options: input.options,
    ...(input.optionMappingSource ? { optionMappingSource: input.optionMappingSource } : {}),
    stage1Hippocampal: {
      retrievedCases,
      totalSomaticDeltaA: round(totalSomaticDeltaA, 3),
      summaryZh: stage1SummaryZh,
      matchedCanonicalRules,
    },
    stage2DualProcess: {
      effectiveOmega: twinOptionA.effectiveOmega,
      system1PreferredKey,
      system2PreferredKey,
      systemsInConflict,
      summaryZh: stage2SummaryZh,
    },
    stage3Valuation: {
      twinOptionA,
      twinOptionB,
      baseOptionA,
      baseOptionB,
      twinNetSvA,
      twinNetSvB,
      twinProbA,
      twinProbB,
      baseProbA,
      baseProbB,
      twinChosenKey,
      baseChosenKey,
      idiosyncraticDivergence,
      divergenceDriversZh,
      rulePull,
      drivingSource,
    },
    stage4ConflictGate: {
      conflictEntropyBits,
      valueConflictIndex,
      predictedRtMs,
      predictedHesitationMultiplier,
      calibratedConfidence,
      shouldProbeOrAbstain,
      activeProbeQuestionZh,
      summaryZh: stage4SummaryZh,
    },
    stage5PragmaticMonologue: {
      twinChoiceLabel,
      baseAiChoiceLabel,
      innerMonologueZh,
      baseAiRationaleZh,
      appliedStyleVector: {
        conclusionFirstIndex: latent.conclusionFirstIndex,
        epistemicHedgingDensity: latent.epistemicHedgingDensity,
        informationCompression: latent.informationCompression,
        pragmaticDirectness: latent.pragmaticDirectness,
      },
    },
  };
}

export function createPredictionSealHash(payload: {
  duelId: string;
  twinChosenKey: 'A' | 'B';
  baseChosenKey: 'A' | 'B';
  twinConfidence: number;
  predictedRtMs: number;
  sealedAtIso: string;
}): string {
  return createHash('sha256').update(JSON.stringify(payload)).digest('hex');
}
