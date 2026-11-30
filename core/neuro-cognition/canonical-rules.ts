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
 * semantic equivalence or paraphrase, so downstream consumers must treat matches as
 * weak priors rather than ground truth. Negation of trigger phrases is handled at the
 * exception-activation layer, not here.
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
    // Negation guard: a scenario that explicitly negates the primary trigger itself
    // ("没有硬性公开发布截止日期的约束") must not activate the rule at all — the
    // bigram overlap is lexical evidence of mention, not of the trigger holding.
    .filter((row) => analyzeConditionPresence(scenarioText, row.rule.primaryTrigger).state !== 'explicitly_negated')
    .sort((a, b) => b.score - a.score)
    .slice(0, topK);
}

export type ExceptionActivationState = 'active' | 'uncertain' | 'inactive';

const AFFIRMATIVE_PRESENT_THRESHOLD = 0.5;
const PARTIAL_PRESENT_THRESHOLD = 0.12;

const CJK_NEGATORS = ['没有', '无', '未', '不', '缺乏', '缺失', '缺少', '不含', '尚未', '并无', '不存在', '不再', '毫无', '没能'];
const CJK_NEGATOR_BLOCKLIST = ['未来', '无论', '无线', '无形', '不仅', '不但', '不可', '不大', '不少', '不免', '不妨', '不像', '不同'];
const LATIN_NEGATORS = ['no', 'not', 'without', 'lack', 'lacking', 'missing', 'absent', 'never', 'neither', 'nor'];
const DOUBLE_NEGATION_PATTERN = /并非没有|不是没有|并不是没有|并非无|不无|not\s+without/i;
const CLAUSE_SPLIT_PATTERN = /[，。；！？!?,;、\n]|除非|但是|但(?:仍|却)?|不过|然而|unless|except|\bbut\b|however/i;

/**
 * Split a scenario into punctuation/pivot-delimited clauses. Negation scope in
 * both Chinese and English is clause-local, so polarity analysis must never
 * look across clause boundaries.
 */
export function splitScenarioClauses(text: string): string[] {
  return text
    .split(CLAUSE_SPLIT_PATTERN)
    .map((clause) => clause.trim())
    .filter((clause) => clause.length > 0);
}

function cjkWindowHasNegation(clause: string, windowStart: number, windowEnd: number): boolean {
  if (windowEnd <= windowStart) return false;
  const windowText = clause.slice(windowStart, windowEnd);
  if (DOUBLE_NEGATION_PATTERN.test(windowText)) return false;
  for (const negator of CJK_NEGATORS) {
    let searchFrom = windowStart;
    while (searchFrom < windowEnd) {
      const idx = clause.indexOf(negator, searchFrom);
      if (idx < 0 || idx >= windowEnd) break;
      // Skip false-positive completions: single-char negators like 未/无/不 are
      // part of non-negating words (未来, 无论, 不仅…) — check the following char.
      const bigram = clause.slice(idx, idx + 2);
      if (negator.length === 1 && CJK_NEGATOR_BLOCKLIST.includes(bigram)) {
        searchFrom = idx + 1;
        continue;
      }
      // A negator swallowed inside a double negation does not negate.
      const localContext = clause.slice(Math.max(windowStart, idx - 2), Math.min(clause.length, idx + negator.length + 2));
      if (DOUBLE_NEGATION_PATTERN.test(localContext)) {
        searchFrom = idx + 1;
        continue;
      }
      return true;
    }
  }
  return false;
}

function latinWindowHasNegation(windowText: string): boolean {
  if (!windowText) return false;
  if (DOUBLE_NEGATION_PATTERN.test(windowText)) return false;
  const words = windowText.toLowerCase().match(/[a-z]{2,}/g) ?? [];
  return words.some((word) => LATIN_NEGATORS.includes(word));
}

/**
 * Determine whether a single occurrence of `token` inside `clause` is negated.
 * Both the CJK character window AND the Latin word window are always scanned,
 * regardless of the token's script: Chinese scenarios routinely negate mixed
 * phrases like "没有headcount编制", where the negator is Chinese but the
 * condition token is Latin — script-specific windows miss that polarity.
 */
function occurrenceNegated(clause: string, occurrenceIndex: number): boolean {
  const windowStart = Math.max(0, occurrenceIndex - 12);
  if (cjkWindowHasNegation(clause, windowStart, occurrenceIndex)) return true;
  const prefixWords = clause.slice(0, occurrenceIndex).toLowerCase().match(/[a-z]{2,}/g) ?? [];
  const windowText = prefixWords.slice(-4).join(' ');
  return latinWindowHasNegation(windowText);
}

export type ConditionPresenceState = 'affirmed_present' | 'explicitly_negated' | 'partial' | 'unmentioned';

export interface ConditionPresenceAnalysis {
  state: ConditionPresenceState;
  /** Lexical coverage ignoring polarity: fraction of condition tokens occurring anywhere. */
  coverage: number;
  /** Coverage counting only occurrences NOT preceded by a negation cue. */
  affirmedCoverage: number;
  /** Coverage of tokens whose occurrences are ALL negated. */
  negatedCoverage: number;
}

/**
 * Negation-aware presence analysis of a condition phrase inside a scenario.
 * The motivating failure of pure bag-of-bigrams matching: a scenario stating
 * "当前没有回滚预案" (there is NO rollback plan) contains the bigrams of the
 * condition "回滚预案", so naive coverage reads the ABSENT condition as present
 * and the exception gate fires backwards. This analyzer works clause-locally:
 * a token occurrence preceded by a negation cue within its clause counts as
 * negated evidence, not affirmative evidence. Double negations ("并非没有")
 * cancel the negation.
 */
export function analyzeConditionPresence(scenarioText: string, conditionText: string): ConditionPresenceAnalysis {
  const tokens = uniqueTokens(conditionText);
  if (!tokens.length) return { state: 'unmentioned', coverage: 0, affirmedCoverage: 0, negatedCoverage: 0 };

  const clauses = splitScenarioClauses(scenarioText.toLowerCase());
  let affirmedHits = 0;
  let negatedHits = 0;

  for (const token of tokens) {
    let sawAffirmed = false;
    let sawNegated = false;
    for (const clause of clauses) {
      let searchFrom = 0;
      while (searchFrom <= clause.length) {
        const idx = clause.indexOf(token, searchFrom);
        if (idx < 0) break;
        if (occurrenceNegated(clause, idx)) sawNegated = true;
        else sawAffirmed = true;
        searchFrom = idx + Math.max(1, token.length);
      }
    }
    if (sawAffirmed) affirmedHits += 1;
    else if (sawNegated) negatedHits += 1;
  }

  const total = tokens.length;
  const affirmedCoverage = round(affirmedHits / total, 3);
  const negatedCoverage = round(negatedHits / total, 3);
  const coverage = round((affirmedHits + negatedHits) / total, 3);

  let state: ConditionPresenceState = 'unmentioned';
  if (affirmedCoverage >= AFFIRMATIVE_PRESENT_THRESHOLD) state = 'affirmed_present';
  else if (affirmedCoverage < AFFIRMATIVE_PRESENT_THRESHOLD && negatedCoverage >= AFFIRMATIVE_PRESENT_THRESHOLD) state = 'explicitly_negated';
  else if (coverage >= PARTIAL_PRESENT_THRESHOLD) state = 'partial';
  return { state, coverage, affirmedCoverage, negatedCoverage };
}

/**
 * Conservative lexical approximation of the canonical exception-activation gate,
 * mirroring the M16 semantics of the decision layer: required-present conditions
 * must be AFFIRMATIVELY established in the scenario text; required-absent
 * conditions must be AFFIRMATIVELY established as absent — i.e. the scenario
 * explicitly negates them ("没有回滚预案" satisfies {回滚预案, absent}). Silence
 * satisfies neither: unmentioned conditions can never activate an exception,
 * they fall back to 'inactive' (primary rule governs). Partial lexical presence
 * is the gray zone 'uncertain', in which callers must apply NO rule pull at all.
 */
export function evaluateExceptionActivation(
  exception: CanonicalRuleSummary['exceptions'][number],
  scenarioText: string,
): ExceptionActivationState {
  const conditions = exception.triggerConditions.length
    ? exception.triggerConditions
    : [{ condition: exception.trigger, requiredState: 'present' as const }];

  let presentTotal = 0;
  let presentSatisfied = 0;
  let absentTotal = 0;
  let absentSatisfied = 0;
  let anyViolation = false;
  let anyUncertain = false;

  for (const condition of conditions) {
    const analysis = analyzeConditionPresence(scenarioText, condition.condition);
    if (condition.requiredState === 'present') {
      presentTotal += 1;
      if (analysis.state === 'affirmed_present') presentSatisfied += 1;
      else if (analysis.state === 'explicitly_negated') anyViolation = true;
      else if (analysis.state === 'partial') anyUncertain = true;
    } else {
      absentTotal += 1;
      if (analysis.state === 'explicitly_negated') absentSatisfied += 1;
      else if (analysis.state === 'affirmed_present') anyViolation = true;
      else if (analysis.state === 'partial') anyUncertain = true;
    }
  }

  if (anyViolation) return 'inactive';
  if (anyUncertain) return 'uncertain';
  if (presentSatisfied === presentTotal && absentSatisfied === absentTotal) return 'active';
  return 'inactive';
}

export interface ActionAlignment {
  direction: 'A' | 'B' | 'neutral';
  strength: number;
  overlapA: number;
  overlapB: number;
  signedOverlapA: number;
  signedOverlapB: number;
}

const NEGATION_CUE_PATTERN = /(暂不|不再|拒绝|推迟|延后|停止|放弃|避免|绝不|切勿|取消|暂缓|不采用|不执行|不发布|不进行|不推进|不做|不要|不用|不去|延期|delay|defer|avoid|refuse|postpone|hold off|do not|don't|stop|never)/i;

function hasNegationCue(text: string): boolean {
  return NEGATION_CUE_PATTERN.test(text);
}

/**
 * Graded lexical alignment between a rule action phrase and the two option texts,
 * using the same bilingual tokenizer as episodic retrieval. Negation-parity aware:
 * an option that NEGATES the action tokens ("暂不发布宽demo" vs action "发布宽demo")
 * counts AGAINST alignment rather than for it — otherwise a rule against doing X
 * would push away from the very option that refrains from doing X. Strength scales
 * with the margin of signed overlapping tokens, saturating at a margin of 3.
 */
export function computeActionAlignment(actionText: string, optionAText: string, optionBText: string): ActionAlignment {
  const actionTokens = uniqueTokens(actionText);
  if (!actionTokens.length) return { direction: 'neutral', strength: 0, overlapA: 0, overlapB: 0, signedOverlapA: 0, signedOverlapB: 0 };
  const aTokens = new Set(tokenizeBilingual(optionAText));
  const bTokens = new Set(tokenizeBilingual(optionBText));
  const overlapA = actionTokens.filter((token) => aTokens.has(token)).length;
  const overlapB = actionTokens.filter((token) => bTokens.has(token)).length;

  const actionNegated = hasNegationCue(actionText);
  const signedOverlapA = overlapA * (hasNegationCue(optionAText) === actionNegated ? 1 : -1);
  const signedOverlapB = overlapB * (hasNegationCue(optionBText) === actionNegated ? 1 : -1);

  if (signedOverlapA === signedOverlapB) {
    return { direction: 'neutral', strength: 0, overlapA, overlapB, signedOverlapA, signedOverlapB };
  }
  return {
    direction: signedOverlapA > signedOverlapB ? 'A' : 'B',
    strength: round(clamp(Math.abs(signedOverlapA - signedOverlapB) / 3, 0, 1), 3),
    overlapA,
    overlapB,
    signedOverlapA,
    signedOverlapB,
  };
}

const SAFETY_CONSTRAINT_CUES = /合规|合法|法律|监管|隐私|支付|安全|保密|受监管|数据出境|compliance|legal|privacy|regulated|safety|security|confidential/i;

export type RuleConstraintMode = 'hard_veto' | 'soft_prior';

/**
 * Classify whether the operative rule action behaves as a lexicographic hard
 * constraint or a compensable soft preference:
 * - negative-polarity actions encode explicit prohibitions ("never ship when X")
 *   and are always hard vetoes, whether primary or exception;
 * - activated EXCEPTIONS in safety/regulatory/privacy-cued domains are
 *   overriding red lines even when their action polarity is positive;
 * - positive primary preferences remain bounded, compensable priors — upside
 *   may legitimately overturn a mere preference.
 */
export function classifyRuleConstraintMode(
  operative: { action: string; polarity: 'positive' | 'negative'; trigger?: string; source: 'primary' | 'exception' },
): RuleConstraintMode {
  if (operative.polarity === 'negative') return 'hard_veto';
  if (operative.source === 'exception' && SAFETY_CONSTRAINT_CUES.test(`${operative.action} ${operative.trigger ?? ''}`)) {
    return 'hard_veto';
  }
  return 'soft_prior';
}
