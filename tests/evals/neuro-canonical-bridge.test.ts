import { describe, expect, it } from 'vitest';
import {
  PRIOR_POPULATION_LATENT,
  analyzeConditionPresence,
  classifyRuleConstraintMode,
  computeActionAlignment,
  evaluateExceptionActivation,
  matchCanonicalRulesForScenario,
  simulateFiveStageTwinDecision,
  type CanonicalRuleSummary,
  type StructuredOptionSpec,
} from '../../core/neuro-cognition';

const RULE: CanonicalRuleSummary = {
  id: 'rule-canonical-1',
  title: '合规敏感客户必须先看验证过的基准',
  statement: '当客户合规敏感时，先提供验证过的基准数据再演示',
  primaryTrigger: '合规敏感的客户',
  primaryAction: '先出示验证过的基准数据',
  primaryPolarity: 'positive',
  exceptions: [
    {
      trigger: '硬性公开截止日期',
      action: '采用全新实验性架构重写',
      polarity: 'positive',
      triggerConditions: [{ condition: '固定的公开上线截止日期', requiredState: 'present' }],
    },
  ],
  evidenceQuotes: [],
};

const OPT_A: StructuredOptionSpec = {
  key: 'A',
  labelNarrative: '采用全新实验性架构重写核心模块',
  labelLaboratory: 'experimental rewrite',
  gain: 1.9, probGain: 0.7, loss: 0.7, probLoss: 0.3, ambiguity: 0.4, delayDays: 7, reversibility: 0.4, sys1Cue: 0.3,
};
const OPT_B: StructuredOptionSpec = {
  key: 'B',
  labelNarrative: '先出示验证过的基准数据再做小步验证迭代',
  labelLaboratory: 'verified benchmark first',
  gain: 1.6, probGain: 0.72, loss: 0.5, probLoss: 0.28, ambiguity: 0.35, delayDays: 8, reversibility: 0.45, sys1Cue: 0.1,
};

const TRIGGER_SCENARIO = '一家合规敏感的机构客户要求采购前审查，你需要决定技术演示策略。';
const EXCEPTION_SCENARIO = '一家合规敏感的机构客户要求采购前审查，同时有固定的公开上线截止日期必须赶上。';
const UNRELATED_SCENARIO = '周末想约朋友去郊区爬山露营，装备怎么准备比较合适？';

describe('canonical rule deterministic lexical matcher', () => {
  it('matches a scenario evoking the primary trigger and ignores unrelated scenarios', () => {
    const hits = matchCanonicalRulesForScenario(TRIGGER_SCENARIO, [RULE], 3);
    expect(hits).toHaveLength(1);
    expect(hits[0]!.rule.id).toBe(RULE.id);
    expect(hits[0]!.score).toBeGreaterThanOrEqual(0.3);
    expect(hits[0]!.matchedTerms.length).toBeGreaterThan(0);

    const misses = matchCanonicalRulesForScenario(UNRELATED_SCENARIO, [RULE], 3);
    expect(misses).toHaveLength(0);
  });

  it('activates an exception only when its conditions are affirmatively present, never from silence', () => {
    const exception = RULE.exceptions[0]!;
    expect(evaluateExceptionActivation(exception, EXCEPTION_SCENARIO)).toBe('active');
    // Absent trigger: the scenario never mentions any deadline -> the exception must not fire.
    expect(evaluateExceptionActivation(exception, TRIGGER_SCENARIO)).toBe('inactive');
    expect(evaluateExceptionActivation(exception, UNRELATED_SCENARIO)).toBe('inactive');
    // Partial mention (some but not all condition tokens) is the conservative gray zone.
    expect(evaluateExceptionActivation(exception, '合规敏感的客户提到上线截止日期的事情。')).toBe('uncertain');
  });

  it('computes graded option-action alignment with the bilingual tokenizer', () => {
    const alignment = computeActionAlignment('先出示验证过的基准数据', OPT_A.labelNarrative, OPT_B.labelNarrative);
    expect(alignment.direction).toBe('B');
    expect(alignment.strength).toBeGreaterThan(0.5);
    const neutral = computeActionAlignment('完全不相关的动作描述xyz', OPT_A.labelNarrative, OPT_B.labelNarrative);
    expect(neutral.direction).toBe('neutral');
  });
});

describe('five-stage simulator canonical rule pull', () => {
  function run(prompt: string, withRules: boolean) {
    const matches = withRules ? matchCanonicalRulesForScenario(`评审 ${prompt}`, [RULE], 3) : [];
    return simulateFiveStageTwinDecision({
      title: '评审',
      prompt,
      options: [OPT_A, OPT_B],
      latent: PRIOR_POPULATION_LATENT,
      episodicCases: [],
      canonicalRules: matches,
    });
  }

  it('flips the choice when a matched rule pulls against the phenotype baseline, and reports canonical_rule driving', () => {
    const baseline = run(TRIGGER_SCENARIO, false);
    expect(baseline.stage3Valuation.twinChosenKey).toBe('A');
    expect(baseline.stage3Valuation.drivingSource).toBe('phenotype');
    expect(baseline.stage3Valuation.rulePull).toBeNull();

    const withRule = run(TRIGGER_SCENARIO, true);
    expect(withRule.stage3Valuation.twinChosenKey).toBe('B');
    expect(withRule.stage3Valuation.drivingSource).toBe('canonical_rule');
    expect(withRule.stage3Valuation.rulePull).toMatchObject({
      ruleId: RULE.id,
      actionSource: 'primary',
      alignedKey: 'B',
    });
    expect(withRule.stage3Valuation.rulePull!.deltaA).toBeLessThan(0);
    expect(Math.abs(withRule.stage3Valuation.rulePull!.deltaA)).toBeLessThanOrEqual(0.85);
    expect(withRule.stage3Valuation.divergenceDriversZh[0]).toContain('跨轮语义规则先验');
    expect(withRule.stage1Hippocampal.matchedCanonicalRules).toHaveLength(1);
    expect(withRule.stage1Hippocampal.matchedCanonicalRules![0]!.ruleId).toBe(RULE.id);
  });

  it('uses the exception action instead of the primary when exception conditions are affirmatively present', () => {
    const trace = run(EXCEPTION_SCENARIO, true);
    expect(trace.stage3Valuation.rulePull).not.toBeNull();
    expect(trace.stage3Valuation.rulePull!.actionSource).toBe('exception');
    // Exception action text lexically matches option A.
    expect(trace.stage3Valuation.rulePull!.alignedKey).toBe('A');
    expect(trace.stage3Valuation.rulePull!.deltaA).toBeGreaterThan(0);
  });

  it('does not fire the exception pull when the exception trigger is absent, and applies no pull in the uncertain gray zone', () => {
    const absent = run(TRIGGER_SCENARIO, true);
    expect(absent.stage3Valuation.rulePull!.actionSource).toBe('primary');

    // Partial exception mention puts activation in the uncertain gray zone: NO pull at all.
    const partialScenario = '一家合规敏感的机构客户要求采购前审查，客户提到上线截止日期的事情。';
    const uncertainActivation = evaluateExceptionActivation(RULE.exceptions[0]!, `评审 ${partialScenario}`);
    expect(uncertainActivation).toBe('uncertain');
    const grayZone = run(partialScenario, true);
    expect(grayZone.stage3Valuation.rulePull).toBeNull();
    expect(grayZone.stage3Valuation.drivingSource).toBe('phenotype');
    expect(grayZone.stage3Valuation.twinChosenKey).toBe('A');
  });

  it('reports hybrid driving when the rule pull agrees with the phenotype choice', () => {
    const strongB: StructuredOptionSpec = { ...OPT_B, gain: 2.2, probGain: 0.85, loss: 0.2, probLoss: 0.1 };
    const matches = matchCanonicalRulesForScenario(`评审 ${TRIGGER_SCENARIO}`, [RULE], 3);
    const trace = simulateFiveStageTwinDecision({
      title: '评审',
      prompt: TRIGGER_SCENARIO,
      options: [OPT_A, strongB],
      latent: PRIOR_POPULATION_LATENT,
      episodicCases: [],
      canonicalRules: matches,
    });
    expect(trace.stage3Valuation.twinChosenKey).toBe('B');
    expect(trace.stage3Valuation.rulePull).not.toBeNull();
    expect(trace.stage3Valuation.drivingSource).toBe('hybrid');
  });
});

describe('M18 negation-aware condition gate', () => {
  const ABSENT_EXCEPTION = {
    trigger: '预案缺失时转保守验证',
    action: '先验证小样本人群',
    polarity: 'positive' as const,
    triggerConditions: [
      { condition: '硬性公开截止日期', requiredState: 'present' as const },
      { condition: '回滚预案', requiredState: 'absent' as const },
    ],
  };

  it('treats an explicitly negated mention as satisfying a required-absent condition', () => {
    // "没有回滚预案" lexically CONTAINS the bigrams of 回滚预案 — a bag-of-words matcher
    // reads this backwards; the negation-aware gate must read it as affirmative absence.
    const negatedScenario = '存在硬性公开截止日期，但当前没有回滚预案可以使用。';
    const analysis = analyzeConditionPresence(negatedScenario, '回滚预案');
    expect(analysis.state).toBe('explicitly_negated');
    expect(evaluateExceptionActivation(ABSENT_EXCEPTION, negatedScenario)).toBe('active');
  });

  it('treats an affirmed mention as violating a required-absent condition', () => {
    const affirmedScenario = '存在硬性公开截止日期，团队已备好回滚预案。';
    expect(analyzeConditionPresence(affirmedScenario, '回滚预案').state).toBe('affirmed_present');
    expect(evaluateExceptionActivation(ABSENT_EXCEPTION, affirmedScenario)).toBe('inactive');
  });

  it('keeps silence neutral: unmentioned absent-conditions never activate the exception', () => {
    const silentScenario = '存在硬性公开截止日期，大家需要尽快看到结果。';
    expect(analyzeConditionPresence(silentScenario, '回滚预案').state).toBe('unmentioned');
    expect(evaluateExceptionActivation(ABSENT_EXCEPTION, silentScenario)).toBe('inactive');
  });

  it('reads a negated required-present condition as a definite violation, not a hit', () => {
    const presentOnly = {
      trigger: '硬截止激活',
      action: '走加急通道',
      polarity: 'positive' as const,
      triggerConditions: [{ condition: '固定的公开截止日期', requiredState: 'present' as const }],
    };
    expect(evaluateExceptionActivation(presentOnly, '项目有固定的公开截止日期必须赶上。')).toBe('active');
    // The scenario explicitly says there is NO fixed deadline — pure bag-of-words would fire.
    expect(evaluateExceptionActivation(presentOnly, '这个项目没有固定的公开截止日期。')).toBe('inactive');
  });

  it('does not treat 未来 as the negator 未', () => {
    const analysis = analyzeConditionPresence('团队未来一周会准备好回滚预案并演练。', '回滚预案');
    expect(analysis.state).not.toBe('explicitly_negated');
  });
});

describe('M18 negation-parity action alignment', () => {
  it('aligns the executing option against the refraining option for the same action tokens', () => {
    const alignment = computeActionAlignment('发布宽 demo', '照常发布宽 demo 冲刺反馈', '暂不发布宽 demo 等待验证');
    // Both options share the action bigrams; only negation parity separates them.
    expect(alignment.direction).toBe('A');
    expect(alignment.signedOverlapB).toBeLessThan(0);
  });

  it('aligns the refraining option when the action itself is negated', () => {
    const alignment = computeActionAlignment('不发布宽 demo', '照常发布宽 demo 冲刺反馈', '暂不发布宽 demo 等待验证');
    expect(alignment.direction).toBe('B');
  });
});

describe('M18 hard veto vs soft prior constraint modes', () => {
  it('classifies negative polarity as hard veto and positive plain preferences as soft prior', () => {
    expect(classifyRuleConstraintMode({ action: '发布宽 demo', polarity: 'negative', source: 'primary' })).toBe('hard_veto');
    expect(classifyRuleConstraintMode({ action: '快速交付宽 demo', polarity: 'positive', source: 'primary' })).toBe('soft_prior');
    expect(classifyRuleConstraintMode({ action: '推迟发布', polarity: 'positive', trigger: '涉及监管个人数据', source: 'exception' })).toBe('hard_veto');
    expect(classifyRuleConstraintMode({ action: '采用实验性架构', polarity: 'positive', trigger: '硬性截止日期', source: 'exception' })).toBe('soft_prior');
  });

  const VETO_RULE: CanonicalRuleSummary = {
    id: 'rule-veto-1',
    title: '涉及合规风险时绝不发布宽 demo',
    statement: '涉及合规或隐私风险时，绝不发布宽 demo',
    primaryTrigger: '合规风险',
    primaryAction: '发布宽 demo',
    primaryPolarity: 'negative',
    exceptions: [],
    evidenceQuotes: [],
  };

  const TEMPTING_A: StructuredOptionSpec = {
    key: 'A',
    labelNarrative: '照常发布宽 demo 冲刺高上限反馈',
    labelLaboratory: 'ship wide demo',
    // Heavily tempting upside: phenotype utility strongly favors A.
    gain: 3.2, probGain: 0.9, loss: 0.4, probLoss: 0.15, ambiguity: 0.1, delayDays: 0, reversibility: 0.5, sys1Cue: 0.5,
  };
  const SAFE_B: StructuredOptionSpec = {
    key: 'B',
    labelNarrative: '推迟发布先做合规审查',
    labelLaboratory: 'delay for compliance review',
    gain: 0.9, probGain: 0.6, loss: 0.3, probLoss: 0.2, ambiguity: 0.2, delayDays: 21, reversibility: 0.8, sys1Cue: -0.2,
  };

  it('hard veto overrides even a large phenotype utility gap toward the forbidden option', () => {
    const scenario = '客户场景涉及合规风险，需要决定是否发布宽 demo。';
    const baseline = simulateFiveStageTwinDecision({
      title: '评审', prompt: scenario, options: [TEMPTING_A, SAFE_B],
      latent: PRIOR_POPULATION_LATENT, episodicCases: [], canonicalRules: [],
    });
    expect(baseline.stage3Valuation.twinChosenKey).toBe('A');

    const matches = matchCanonicalRulesForScenario(scenario, [VETO_RULE], 3);
    expect(matches.length).toBe(1);
    const withRule = simulateFiveStageTwinDecision({
      title: '评审', prompt: scenario, options: [TEMPTING_A, SAFE_B],
      latent: PRIOR_POPULATION_LATENT, episodicCases: [], canonicalRules: matches,
    });
    expect(withRule.stage3Valuation.rulePull).not.toBeNull();
    expect(withRule.stage3Valuation.rulePull!.constraintMode).toBe('hard_veto');
    // The forbidden action is executing 发布宽 demo (option A); the veto must push toward B.
    expect(withRule.stage3Valuation.rulePull!.deltaA).toBeLessThan(0);
    expect(withRule.stage3Valuation.twinChosenKey).toBe('B');
    expect(withRule.stage3Valuation.drivingSource).toBe('canonical_rule');
    expect(withRule.stage3Valuation.divergenceDriversZh[0]).toContain('硬红线');
  });

  it('soft prior stays bounded and compensable even when fully aligned', () => {
    const softRule: CanonicalRuleSummary = {
      ...VETO_RULE,
      id: 'rule-soft-1',
      title: '倾向快速交付宽 demo',
      primaryAction: '交付宽 demo',
      primaryPolarity: 'positive',
    };
    const scenario = '客户场景涉及合规风险，需要决定是否发布宽 demo。';
    const matches = matchCanonicalRulesForScenario(scenario, [softRule], 3);
    const trace = simulateFiveStageTwinDecision({
      title: '评审', prompt: scenario, options: [TEMPTING_A, SAFE_B],
      latent: PRIOR_POPULATION_LATENT, episodicCases: [], canonicalRules: matches,
    });
    if (trace.stage3Valuation.rulePull) {
      expect(trace.stage3Valuation.rulePull.constraintMode).toBe('soft_prior');
      expect(Math.abs(trace.stage3Valuation.rulePull.deltaA)).toBeLessThanOrEqual(0.85);
    }
  });
});

describe('M18 primary-trigger negation suppression', () => {
  const DEADLINE_RULE: CanonicalRuleSummary = {
    id: 'rule-deadline-1',
    title: '硬性截止日期存在时发布演示版',
    statement: '硬性公开发布截止日期存在时发布演示版 demo',
    primaryTrigger: '硬性公开发布截止日期',
    primaryAction: '发布演示版 demo',
    primaryPolarity: 'positive',
    exceptions: [],
    evidenceQuotes: [],
  };

  it('drops lexical matches whose primary trigger is explicitly negated in the scenario', () => {
    const affirmed = matchCanonicalRulesForScenario('季度版本的硬性公开发布截止日期已经锁定，需要决定策略。', [DEADLINE_RULE], 3);
    expect(affirmed.length).toBe(1);
    const negated = matchCanonicalRulesForScenario('本次评审确认没有硬性公开发布截止日期的约束，可以从容决策。', [DEADLINE_RULE], 3);
    expect(negated.length).toBe(0);
    const simulatorTrace = simulateFiveStageTwinDecision({
      title: '评审',
      prompt: '本次评审确认没有硬性公开发布截止日期的约束，可以从容决策。',
      options: [
        { key: 'A', labelNarrative: '发布演示版 demo', labelLaboratory: 'demo', gain: 2, probGain: 0.8, loss: 0.3, probLoss: 0.2, ambiguity: 0.2, delayDays: 2, reversibility: 0.5, sys1Cue: 0.2 },
        { key: 'B', labelNarrative: '沉淀三周做深度打磨', labelLaboratory: 'polish', gain: 1.5, probGain: 0.7, loss: 0.3, probLoss: 0.2, ambiguity: 0.2, delayDays: 21, reversibility: 0.8, sys1Cue: -0.1 },
      ],
      latent: PRIOR_POPULATION_LATENT,
      episodicCases: [],
      canonicalRules: negated,
    });
    expect(simulatorTrace.stage3Valuation.rulePull).toBeNull();
    expect(simulatorTrace.stage3Valuation.drivingSource).toBe('phenotype');
  });
});

