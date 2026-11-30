import { describe, expect, it } from 'vitest';
import { canonicalPayloadFromRule, canonicalTriggerConditionSummary, chooseCanonicalTargetId, DEFAULT_EXCEPTION_ACTIVATION, formatCanonicalRuleForContext, mergeEvidenceProvenance, normalizeCanonicalTriggerConditions, normalizeRuleKey, parseCanonicalRulePayload, parseMemoryConsolidationEnabled, sameCanonicalAction, type ConsolidationRulePlan } from '../../core/consolidation';

function plan(overrides: Partial<ConsolidationRulePlan> = {}): ConsolidationRulePlan {
  return {
    canonicalItemId: '', ruleKey: 'Unfamiliar Work Validation', statement: 'When unfamiliar technical work is present, prefer a small verified benchmark.', primaryTrigger: 'unfamiliar technical work', primaryAction: 'use a small verified benchmark', primaryPolarity: 'positive', exceptions: [], boundary: '', confidence: 0.7, evidence: [], mergedItemIds: [], supersededItemIds: [], ...overrides,
  };
}

describe('canonical consolidation primitives', () => {
  it('parses the generic consolidation feature flag with enabled as the safe default', () => {
    expect(parseMemoryConsolidationEnabled(undefined)).toBe(true);
    expect(parseMemoryConsolidationEnabled('')).toBe(true);
    expect(parseMemoryConsolidationEnabled('1')).toBe(true);
    expect(parseMemoryConsolidationEnabled('true')).toBe(true);
    expect(parseMemoryConsolidationEnabled('on')).toBe(true);
    expect(parseMemoryConsolidationEnabled('0')).toBe(false);
    expect(parseMemoryConsolidationEnabled('false')).toBe(false);
    expect(parseMemoryConsolidationEnabled('off')).toBe(false);
    expect(() => parseMemoryConsolidationEnabled('sometimes')).toThrow(/Invalid MINDMIRROR_CONSOLIDATION_ENABLED/);
  });

  it('normalizes rule keys and resolves an existing canonical target by id before key', () => {
    const payload = canonicalPayloadFromRule(plan());
    expect(normalizeRuleKey('Unfamiliar Work Validation!')).toBe('unfamiliar-work-validation');
    expect(payload.ruleKey).toBe('unfamiliar-work-validation');
    expect(chooseCanonicalTargetId(plan({ canonicalItemId: 'canonical-1', ruleKey: 'different' }), [{ id: 'canonical-1', canonicalRule: payload }])).toBe('canonical-1');
    expect(chooseCanonicalTargetId(plan({ canonicalItemId: '', ruleKey: 'unfamiliar work validation' }), [{ id: 'canonical-2', canonicalRule: payload }])).toBe('canonical-2');
    expect(chooseCanonicalTargetId(plan({ canonicalItemId: 'missing' }), [{ id: 'canonical-2', canonicalRule: null }])).toBeNull();
  });

  it('merges evidence provenance without duplicates and preserves counter-evidence priority', () => {
    const merged = mergeEvidenceProvenance([
      { evidenceId: 'e1', polarity: 'support', note: 'initial support' },
      { evidenceId: 'e2', polarity: 'context', note: 'background' },
    ], [
      { evidenceId: 'e1', polarity: 'counter', note: 'later correction' },
      { evidenceId: 'e2', polarity: 'support', note: 'qualifying support' },
      { evidenceId: 'e3', polarity: 'context', note: '' },
    ]);
    expect(merged.map((link) => link.evidenceId)).toEqual(['e1', 'e2', 'e3']);
    expect(merged[0]).toMatchObject({ polarity: 'counter' });
    expect(merged[0].note).toContain('initial support');
    expect(merged[0].note).toContain('later correction');
    expect(merged[1].polarity).toBe('support');
  });

  it('serializes explicit positive and negative polarity plus the strict exception gate into prediction context', () => {
    const payload = canonicalPayloadFromRule(plan({
      primaryAction: 'ship a broad demo',
      primaryPolarity: 'negative',
      exceptions: [{
        trigger: 'a fixed public commitment is present, labeled sample data is present, and regulated data is absent',
        action: 'ship the broad labeled demo',
        polarity: 'positive',
        triggerConditions: [
          { condition: 'a fixed public commitment', requiredState: 'present' },
          { condition: 'labeled sample data', requiredState: 'present' },
          { condition: 'regulated data', requiredState: 'absent' },
        ],
      }],
      boundary: 'Outside the trigger, use ordinary cost and reversibility judgment.',
    }));
    expect(parseCanonicalRulePayload(JSON.parse(JSON.stringify(payload)))).toMatchObject({
      primaryPolarity: 'negative',
      exceptions: [{
        polarity: 'positive',
        triggerConditions: [
          { condition: 'a fixed public commitment', requiredState: 'present' },
          { condition: 'labeled sample data', requiredState: 'present' },
          { condition: 'regulated data', requiredState: 'absent' },
        ],
      }],
    });
    const formatted = formatCanonicalRuleForContext(payload, [
      { evidenceId: 'e1', polarity: 'support', quote: 'Earlier broad statement.', createdAt: '2026-01-01T00:00:00Z' },
      { evidenceId: 'e2', polarity: 'counter', quote: 'Later correction: I do not always ship broad.', createdAt: '2026-01-02T00:00:00Z' },
    ]);
    expect(formatted).toContain('negative polarity: when the trigger is present, avoid/do not do this action');
    expect(formatted).toContain('positive polarity: when the trigger is present, prefer/do this action');
    expect(formatted).toContain('CONJUNCTIVE CONDITION CHECKLIST');
    expect(formatted).toContain('REQUIRED PRESENT: a fixed public commitment');
    expect(formatted).toContain('REQUIRED PRESENT: labeled sample data');
    expect(formatted).toContain('REQUIRED ABSENT: regulated data (this state must be absent or false)');
    expect(formatted).toContain('follow the checklist');
    expect(DEFAULT_EXCEPTION_ACTIVATION).toContain('linked user evidence');
    expect(formatted).toContain(DEFAULT_EXCEPTION_ACTIVATION);
    expect(formatted).toContain('2 linked evidence items (support 1, counter 1)');
    expect(formatted).toContain('KEY EVIDENCE EXCERPT 1 [support]: Earlier broad statement.');
    expect(formatted).toContain('KEY EVIDENCE EXCERPT 2 [counter]: Later correction: I do not always ship broad.');
    expect(formatted).toContain('EVIDENCE EXCERPT ROLE');
    expect(formatted).toContain('newer explicit user corrections, reversals, and boundary refinements have already superseded');
  });

  it('detects operationally duplicate primary and exception actions without over-merging distinct actions', () => {
    expect(sameCanonicalAction('run a narrow rehearsal', 'run narrow rehearsal before broad claims')).toBe(true);
    expect(sameCanonicalAction('run narrow rollback rehearsal before broad claims', 'run a narrow rollback rehearsal instead of broad drills')).toBe(true);
    expect(sameCanonicalAction('verify the small sample', 'verify small sample')).toBe(true);
    expect(sameCanonicalAction('verify a small sample', 'ship a broad demo')).toBe(false);
  });

  it('normalizes conjunctive trigger conditions without collapsing their required state', () => {
    const normalized = normalizeCanonicalTriggerConditions([
      { condition: '  a reversible rehearsal   ', requiredState: 'present' },
      { condition: 'a reversible rehearsal', requiredState: 'present' },
      { condition: 'a reversible rehearsal', requiredState: 'absent' },
      { condition: '', requiredState: 'present' },
      { condition: 'unclassified state', requiredState: 'unknown' },
    ]);
    expect(normalized).toEqual([
      { condition: 'a reversible rehearsal', requiredState: 'present' },
      { condition: 'a reversible rehearsal', requiredState: 'absent' },
    ]);
    expect(canonicalTriggerConditionSummary(normalized)).toBe('present: a reversible rehearsal; absent: a reversible rehearsal');
  });

  it('gates exception activation on affirmative scenario presence and never on memory or evidence alone', () => {
    // The activation semantics tightened after M14: linked user evidence may only establish
    // wording equivalence for a condition the scenario itself affirmatively states. Evidence
    // or memory alone must never activate an exception whose condition is absent from the scenario.
    expect(DEFAULT_EXCEPTION_ACTIVATION).toContain('affirmatively present in the scenario');
    expect(DEFAULT_EXCEPTION_ACTIVATION).toContain('REQUIRED PRESENT');
    expect(DEFAULT_EXCEPTION_ACTIVATION).toContain('REQUIRED ABSENT');
    expect(DEFAULT_EXCEPTION_ACTIVATION).toContain('silence satisfies neither');
    expect(DEFAULT_EXCEPTION_ACTIVATION).toContain('Never activate an exception from memory or evidence alone');
    expect(DEFAULT_EXCEPTION_ACTIVATION).toContain('linked user evidence');
    expect(DEFAULT_EXCEPTION_ACTIVATION).toContain('scenario-stated wording');
    expect(DEFAULT_EXCEPTION_ACTIVATION).not.toContain('directly grounded by linked user evidence');
    const affirmative = DEFAULT_EXCEPTION_ACTIVATION.indexOf('affirmatively present in the scenario');
    const neverAlone = DEFAULT_EXCEPTION_ACTIVATION.indexOf('Never activate an exception from memory or evidence alone');
    expect(affirmative).toBeGreaterThanOrEqual(0);
    expect(neverAlone).toBeGreaterThan(affirmative);
  });

  it('limits canonical evidence excerpts to the latest four compact quotes', () => {
    const payload = canonicalPayloadFromRule(plan({}));
    const formatted = formatCanonicalRuleForContext(payload, [1, 2, 3, 4, 5].map((index) => ({
      evidenceId: `e${index}`,
      polarity: 'support' as const,
      quote: index === 5 ? 'Latest   correction\nwith whitespace.' : `Evidence quote ${index}.`,
      createdAt: `2026-01-0${index}T00:00:00Z`,
    })));
    expect(formatted).not.toContain('Evidence quote 1.');
    for (const index of [2, 3, 4]) expect(formatted).toContain(`Evidence quote ${index}.`);
    expect(formatted).toContain('Latest correction with whitespace.');
    expect((formatted.match(/KEY EVIDENCE EXCERPT/g) ?? []).length).toBe(4);
  });
});
