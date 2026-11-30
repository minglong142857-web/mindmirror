export type CanonicalPolarity = 'positive' | 'negative';
export type CanonicalConditionRequirement = 'present' | 'absent';
export type ProvenancePolarity = 'support' | 'counter' | 'context' | 'denial';

export interface CanonicalTriggerCondition {
  condition: string;
  requiredState: CanonicalConditionRequirement;
}

export interface CanonicalException {
  trigger: string;
  action: string;
  polarity: CanonicalPolarity;
  triggerConditions?: CanonicalTriggerCondition[];
}

export interface CanonicalRulePayload {
  version: 1;
  ruleKey: string;
  statement: string;
  primaryTrigger: string;
  primaryAction: string;
  primaryPolarity: CanonicalPolarity;
  exceptions: CanonicalException[];
  exceptionActivation: string;
  boundary: string;
}

export interface ConsolidationEvidencePlan {
  evidenceId: string;
  polarity: Exclude<ProvenancePolarity, 'denial'>;
  note: string;
}

export interface ConsolidationRulePlan {
  canonicalItemId: string;
  ruleKey: string;
  statement: string;
  primaryTrigger: string;
  primaryAction: string;
  primaryPolarity: CanonicalPolarity;
  exceptions: CanonicalException[];
  boundary: string;
  confidence: number;
  evidence: ConsolidationEvidencePlan[];
  mergedItemIds: string[];
  supersededItemIds: string[];
}

export interface EvidenceProvenanceLink {
  evidenceId: string;
  polarity: ProvenancePolarity;
  note?: string | null;
}

export interface CanonicalContextEvidence extends EvidenceProvenanceLink {
  quote: string;
  createdAt?: string | Date;
}

export const DEFAULT_EXCEPTION_ACTIVATION = 'Apply an exception only when every condition in its trigger is affirmatively satisfied in the scenario. For a decomposed conjunctive checklist, every REQUIRED PRESENT condition must be affirmatively present in the scenario and every REQUIRED ABSENT condition must be affirmatively absent or false in the scenario; silence satisfies neither kind of condition. Surface wording does not need to match the compressed canonical trigger label exactly when linked user evidence explicitly establishes that the scenario-stated wording is the user\'s own formulation of the same condition. Never activate an exception from memory or evidence alone, and never infer absent, unstated, partial, or generic-world-knowledge preconditions; in those cases apply the primary rule instead.';

export function parseMemoryConsolidationEnabled(value: string | undefined | null): boolean {
  if (value === undefined || value === null || value.trim() === '') return true;
  const normalized = value.trim().toLowerCase();
  if (['1', 'true', 'on', 'yes', 'enabled'].includes(normalized)) return true;
  if (['0', 'false', 'off', 'no', 'disabled'].includes(normalized)) return false;
  throw new Error(`Invalid MINDMIRROR_CONSOLIDATION_ENABLED value: ${value}`);
}

export function memoryConsolidationEnabled(value: string | undefined | null = process.env.MINDMIRROR_CONSOLIDATION_ENABLED): boolean {
  return parseMemoryConsolidationEnabled(value);
}

export function normalizeRuleKey(value: string): string {
  const normalized = value.trim().toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').replace(/-{2,}/g, '-').slice(0, 120);
  return normalized || 'unnamed-rule';
}

export function polarityMeaning(polarity: CanonicalPolarity): string {
  return polarity === 'positive'
    ? 'positive polarity: when the trigger is present, prefer/do this action'
    : 'negative polarity: when the trigger is present, avoid/do not do this action';
}

export function normalizeCanonicalTriggerConditions(value: unknown): CanonicalTriggerCondition[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const conditions: CanonicalTriggerCondition[] = [];
  for (const row of value) {
    if (!row || typeof row !== 'object' || Array.isArray(row)) continue;
    const conditionRow = row as Record<string, unknown>;
    if (typeof conditionRow.condition !== 'string') continue;
    if (conditionRow.requiredState !== 'present' && conditionRow.requiredState !== 'absent') continue;
    const condition = conditionRow.condition.replace(/\s+/g, ' ').trim();
    if (!condition) continue;
    const key = `${conditionRow.requiredState}:${condition.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    conditions.push({ condition, requiredState: conditionRow.requiredState });
  }
  return conditions;
}

export function formatCanonicalTriggerCondition(condition: CanonicalTriggerCondition): string {
  return condition.requiredState === 'present'
    ? `REQUIRED PRESENT: ${condition.condition}`
    : `REQUIRED ABSENT: ${condition.condition} (this state must be absent or false)`;
}

export function canonicalTriggerConditionSummary(conditions: CanonicalTriggerCondition[]): string {
  return conditions.map((condition) => `${condition.requiredState}: ${condition.condition}`).join('; ');
}

function actionTokens(value: string): string[] {
  return value.toLowerCase().match(/[\p{L}\p{N}]+/gu)?.filter((token) => !['a', 'an', 'the'].includes(token)) ?? [];
}

export function sameCanonicalAction(left: string, right: string): boolean {
  const leftTokens = actionTokens(left);
  const rightTokens = actionTokens(right);
  if (!leftTokens.length || !rightTokens.length) return false;
  const shortest = Math.min(leftTokens.length, rightTokens.length);
  if (shortest < 2) return leftTokens.join(' ') === rightTokens.join(' ');
  if (leftTokens.slice(0, shortest).join(' ') === rightTokens.slice(0, shortest).join(' ')) return true;
  let commonPrefixLength = 0;
  while (commonPrefixLength < shortest && leftTokens[commonPrefixLength] === rightTokens[commonPrefixLength]) commonPrefixLength += 1;
  return commonPrefixLength >= 3;
}

const provenancePriority: Record<ProvenancePolarity, number> = { context: 0, support: 1, counter: 2, denial: 3 };

export function mergeEvidenceProvenance<T extends EvidenceProvenanceLink>(existing: T[], incoming: T[]): T[] {
  const byEvidenceId = new Map<string, T>();
  const order: string[] = [];
  for (const link of [...existing, ...incoming]) {
    if (!link.evidenceId) continue;
    const current = byEvidenceId.get(link.evidenceId);
    if (!current) {
      byEvidenceId.set(link.evidenceId, { ...link });
      order.push(link.evidenceId);
      continue;
    }
    const winningPolarity = provenancePriority[link.polarity] > provenancePriority[current.polarity] ? link.polarity : current.polarity;
    const notes = Array.from(new Set([current.note?.trim(), link.note?.trim()].filter((note): note is string => Boolean(note))));
    byEvidenceId.set(link.evidenceId, { ...current, ...link, polarity: winningPolarity, note: notes.join(' | ').slice(0, 500) || null });
  }
  return order.map((evidenceId) => byEvidenceId.get(evidenceId)!).filter(Boolean);
}

export function canonicalPayloadFromRule(rule: ConsolidationRulePlan): CanonicalRulePayload {
  return {
    version: 1,
    ruleKey: normalizeRuleKey(rule.ruleKey || rule.primaryTrigger),
    statement: rule.statement.trim(),
    primaryTrigger: rule.primaryTrigger.trim(),
    primaryAction: rule.primaryAction.trim(),
    primaryPolarity: rule.primaryPolarity,
    exceptions: rule.exceptions
      .map((exception) => {
        const triggerConditions = normalizeCanonicalTriggerConditions(exception.triggerConditions);
        return {
          trigger: exception.trigger.trim(),
          action: exception.action.trim(),
          polarity: exception.polarity,
          ...(triggerConditions.length ? { triggerConditions } : {}),
        };
      })
      .filter((exception) => exception.trigger && exception.action),
    exceptionActivation: DEFAULT_EXCEPTION_ACTIVATION,
    boundary: rule.boundary.trim(),
  };
}

export function parseCanonicalRulePayload(value: unknown): CanonicalRulePayload | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const row = value as Record<string, unknown>;
  if (row.version !== 1) return null;
  const strings = ['ruleKey', 'statement', 'primaryTrigger', 'primaryAction', 'exceptionActivation', 'boundary'] as const;
  if (strings.some((key) => typeof row[key] !== 'string')) return null;
  if (row.primaryPolarity !== 'positive' && row.primaryPolarity !== 'negative') return null;
  const exceptions = Array.isArray(row.exceptions) ? row.exceptions.flatMap((exception): CanonicalException[] => {
    if (!exception || typeof exception !== 'object' || Array.isArray(exception)) return [];
    const rowException = exception as Record<string, unknown>;
    if (typeof rowException.trigger !== 'string' || typeof rowException.action !== 'string') return [];
    if (rowException.polarity !== 'positive' && rowException.polarity !== 'negative') return [];
    const triggerConditions = normalizeCanonicalTriggerConditions(rowException.triggerConditions);
    return [{
      trigger: rowException.trigger,
      action: rowException.action,
      polarity: rowException.polarity,
      ...(triggerConditions.length ? { triggerConditions } : {}),
    }];
  }) : [];
  return {
    version: 1,
    ruleKey: normalizeRuleKey(row.ruleKey as string),
    statement: row.statement as string,
    primaryTrigger: row.primaryTrigger as string,
    primaryAction: row.primaryAction as string,
    primaryPolarity: row.primaryPolarity,
    exceptions,
    exceptionActivation: row.exceptionActivation as string,
    boundary: row.boundary as string,
  };
}

function evidenceTimestamp(value: string | Date | undefined): number {
  if (!value) return 0;
  const timestamp = new Date(value).getTime();
  return Number.isFinite(timestamp) ? timestamp : 0;
}

function provenanceTimestamp(value: string | Date | undefined): string {
  if (!value) return 'unknown time';
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date.toISOString().slice(0, 10) : 'unknown time';
}

export function formatCanonicalRuleForContext(
  payload: CanonicalRulePayload,
  evidence: CanonicalContextEvidence[],
): string {
  const chronological = [...evidence].sort((a, b) => evidenceTimestamp(a.createdAt) - evidenceTimestamp(b.createdAt));
  const exceptionLines = payload.exceptions.length
    ? payload.exceptions.flatMap((exception, index) => {
      const header = `EXCEPTION ${index + 1}: WHEN ${exception.trigger} -> ${exception.action} (${polarityMeaning(exception.polarity)})`;
      const conditions = normalizeCanonicalTriggerConditions(exception.triggerConditions);
      if (!conditions.length) return [header];
      return [
        header,
        `EXCEPTION ${index + 1} CONJUNCTIVE CONDITION CHECKLIST (authoritative; every condition must hold before the exception can activate):`,
        ...conditions.map((condition) => `- ${formatCanonicalTriggerCondition(condition)}`),
        'If the compressed trigger summary and this checklist conflict, follow the checklist.',
      ];
    })
    : ['EXCEPTIONS: none recorded.'];
  const counts = evidence.reduce<Record<string, number>>((acc, link) => {
    acc[link.polarity] = (acc[link.polarity] ?? 0) + 1;
    return acc;
  }, {});
  const countText = ['support', 'counter', 'context', 'denial'].filter((key) => counts[key]).map((key) => `${key} ${counts[key]}`).join(', ');
  const provenanceLine = evidence.length
    ? `${evidence.length} linked evidence items (${countText}); earliest ${provenanceTimestamp(chronological[0]?.createdAt)}, latest ${provenanceTimestamp(chronological[chronological.length - 1]?.createdAt)}.`
    : 'No direct evidence quote is currently linked.';
  const compactQuote = (value: string) => value.replace(/\s+/g, ' ').trim().slice(0, 180);
  const excerptLines = chronological.slice(-4).map((link, index) => `KEY EVIDENCE EXCERPT ${index + 1} [${link.polarity}]: ${compactQuote(link.quote)}`);
  return [
    `CANONICAL CONDITIONAL RULE: ${payload.statement}`,
    `PRIMARY RULE: WHEN ${payload.primaryTrigger} -> ${payload.primaryAction} (${polarityMeaning(payload.primaryPolarity)})`,
    ...exceptionLines,
    `EXCEPTION ACTIVATION GATE: ${payload.exceptionActivation || DEFAULT_EXCEPTION_ACTIVATION}`,
    'POLARITY SEMANTICS: positive means prefer/do the stated action; negative means avoid/do not do the stated action. Do not invert either polarity.',
    `BOUNDARY: ${payload.boundary || 'No additional boundary recorded.'}`,
    `EVIDENCE PROVENANCE: ${provenanceLine}`,
    ...excerptLines,
    'EVIDENCE EXCERPT ROLE: the excerpts above are grounding for trigger wording, corrections, and boundary refinements already integrated into the canonical rule. Do not reinterpret them as independent rules or use them to bypass the exception gate.',
    'CONSOLIDATED REPRESENTATION: the canonical rule above already integrates the linked evidence. Do not reinterpret individual historical episodes as independent rules or use them to bypass the exception gate.',
    'TEMPORAL PRECEDENCE: newer explicit user corrections, reversals, and boundary refinements have already superseded earlier broader or contradicted interpretations in this canonical representation.',
  ].join('\n');
}

export function chooseCanonicalTargetId(
  rule: Pick<ConsolidationRulePlan, 'canonicalItemId' | 'ruleKey'>,
  existingCanonicalItems: Array<{ id: string; canonicalRule?: unknown }>,
): string | null {
  if (rule.canonicalItemId && existingCanonicalItems.some((item) => item.id === rule.canonicalItemId)) return rule.canonicalItemId;
  const wantedKey = normalizeRuleKey(rule.ruleKey);
  const match = existingCanonicalItems.find((item) => parseCanonicalRulePayload(item.canonicalRule)?.ruleKey === wantedKey);
  return match?.id ?? null;
}
