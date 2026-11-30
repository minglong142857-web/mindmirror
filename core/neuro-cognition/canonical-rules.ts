import { tokenizeBilingual, uniqueTokens } from './text-tokens';

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function round(value: number, digits = 3): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

/**
 * Compact service-layer projection of a consolidated canonical conditional rule
 * (see core/consolidation.ts CanonicalRulePayload). Deterministic lexical matching
 * only — no LLM calls are permitted inside core/.
 */
export interface CanonicalRuleSummary {
  id: string;
  title: string;
  statement: string;
  primaryTrigger: string;
  primaryAction: string;
  primaryPolarity: 'positive' | 'negative';
  exceptions: Array<{
    trigger: string;
    action: string;
    polarity: 'positive' | 'negative';
    triggerConditions: Array<{ condition: string; requiredState: 'present' | 'absent' }>;
  }>;
  evidenceQuotes: string[];
}

export interface CanonicalRuleMatch {
  rule: CanonicalRuleSummary;
  score: number;
  matchedTerms: string[];
  primaryCoverage: number;
  exceptionCoverage: number;
}

function coverageOf(tokenSet: Set<string>, tokens: string[]): { coverage: number; matched: string[] } {
  if (!tokens.length) return { coverage: 0, matched: [] };
  const matched = tokens.filter((token) => tokenSet.has(token));
  return { coverage: matched.length / tokens.length, matched };
}

/**
 * Deterministic token-overlap matcher: scores each canonical rule against the scenario
 * by the fraction of primary-trigger tokens (CJK bigrams + Latin words) affirmatively
 * present in the scenario text, with a smaller contribution from exception-trigger
 * overlap. Purely lexical: it can recognize shared surface content but cannot understand
 * negation or semantic equivalence, so downstream consumers must treat matches as
 * weak priors rather than ground truth.
 */
export function matchCanonicalRulesForScenario(
  scenarioText: string,
  rules: CanonicalRuleSummary[],
  topK = 3,
): CanonicalRuleMatch[] {
  if (!rules.length) return [];
  const scenarioTokens = new Set(tokenizeBilingual(scenarioText));

  const scored = rules.map((rule): CanonicalRuleMatch => {
    const primaryTokens = uniqueTokens(rule.primaryTrigger);
    const primary = coverageOf(scenarioTokens, primaryTokens);

    let exceptionCoverage = 0;
    const exceptionMatchedTerms: string[] = [];
    for (const exception of rule.exceptions) {
      const conditionText = exception.triggerConditions.map((row) => row.condition).join(' ');
      const exceptionTokens = uniqueTokens(`${exception.trigger} ${conditionText}`);
      const result = coverageOf(scenarioTokens, exceptionTokens);
      if (result.coverage > exceptionCoverage) exceptionCoverage = result.coverage;
      exceptionMatchedTerms.push(...result.matched);
    }

    const score = round(clamp(0.78 * primary.coverage + 0.22 * exceptionCoverage, 0, 1), 3);
    const matchedTerms = Array.from(new Set([...primary.matched, ...exceptionMatchedTerms])).slice(0, 8);
    return {
      rule,
      score,
      matchedTerms,
      primaryCoverage: round(primary.coverage, 3),
      exceptionCoverage: round(exceptionCoverage, 3),
    };
  });

  return scored
    .filter((row) => row.score >= 0.18 && row.matchedTerms.length > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, topK);
}

export type ExceptionActivationState = 'active' | 'uncertain' | 'inactive';

const AFFIRMATIVE_PRESENT_THRESHOLD = 0.5;
const PARTIAL_PRESENT_THRESHOLD = 0.12;

/**
 * Conservative lexical approximation of the canonical exception-activation gate.
 * An exception is 'active' only when every required-present condition is affirmatively
 * present in the scenario text (token coverage above threshold) and no required-absent
 * condition is affirmatively present. A definite violation of a required-absent
 * condition, or total absence of the trigger, is 'inactive' (primary rule governs).
 * Partial presence — some but not all required-present conditions matched — is the
 * gray zone 'uncertain', in which callers must apply NO rule pull at all, mirroring
 * the canonical gate's silence-satisfies-neither semantics.
 */
export function evaluateExceptionActivation(
  exception: CanonicalRuleSummary['exceptions'][number],
  scenarioText: string,
): ExceptionActivationState {
  const scenarioTokens = new Set(tokenizeBilingual(scenarioText));
  const conditions = exception.triggerConditions.length
    ? exception.triggerConditions
    : [{ condition: exception.trigger, requiredState: 'present' as const }];

  let presentTotal = 0;
  let presentSatisfied = 0;
  let presentPartial = 0;
  let absentViolated = false;

  for (const condition of conditions) {
    const tokens = uniqueTokens(condition.condition);
    if (!tokens.length) continue;
    const { coverage } = coverageOf(scenarioTokens, tokens);
    if (condition.requiredState === 'present') {
      presentTotal += 1;
      if (coverage >= AFFIRMATIVE_PRESENT_THRESHOLD) presentSatisfied += 1;
      else if (coverage >= PARTIAL_PRESENT_THRESHOLD) presentPartial += 1;
    } else if (coverage >= AFFIRMATIVE_PRESENT_THRESHOLD) {
      absentViolated = true;
    }
  }

  if (presentTotal > 0 && presentSatisfied === presentTotal && !absentViolated) return 'active';
  if (absentViolated) return 'inactive';
  if (presentSatisfied > 0 || presentPartial > 0) return 'uncertain';
  return 'inactive';
}

export interface ActionAlignment {
  direction: 'A' | 'B' | 'neutral';
  strength: number;
  overlapA: number;
  overlapB: number;
}

/**
 * Graded lexical alignment between a rule action phrase and the two option texts,
 * using the same bilingual tokenizer as episodic retrieval. Strength scales with the
 * margin of distinct overlapping tokens, saturating at a margin of 3.
 */
export function computeActionAlignment(actionText: string, optionAText: string, optionBText: string): ActionAlignment {
  const actionTokens = uniqueTokens(actionText);
  if (!actionTokens.length) return { direction: 'neutral', strength: 0, overlapA: 0, overlapB: 0 };
  const aTokens = new Set(tokenizeBilingual(optionAText));
  const bTokens = new Set(tokenizeBilingual(optionBText));
  const overlapA = actionTokens.filter((token) => aTokens.has(token)).length;
  const overlapB = actionTokens.filter((token) => bTokens.has(token)).length;
  if (overlapA === overlapB) return { direction: 'neutral', strength: 0, overlapA, overlapB };
  return {
    direction: overlapA > overlapB ? 'A' : 'B',
    strength: round(clamp(Math.abs(overlapA - overlapB) / 3, 0, 1), 3),
    overlapA,
    overlapB,
  };
}
