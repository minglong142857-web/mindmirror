import { describe, expect, it } from 'vitest';
import {
  PRIOR_POPULATION_LATENT,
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
    expect(Math.abs(withRule.stage3Valuation.rulePull!.deltaA)).toBeLessThanOrEqual(0.35);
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
