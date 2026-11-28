export interface ContextEvidence { id: string; summary: string; sensitivity: string; itemId?: string; polarity?: string; relevant?: boolean }
export interface ModelContextInput {
  omitEvidenceIds?: boolean;
  evidence?: ContextEvidence[];
  messages?: Array<{ role: string; content: string }>;
  includeHighSensitivity?: boolean;
}

export function buildModelContext(input: ModelContextInput = {}): string {
  const evidence = (input.evidence ?? []).filter((item) => {
    if (item.relevant === false) return false;
    if (item.sensitivity === 'low' || item.sensitivity === 'medium') return true;
    return input.includeHighSensitivity === true && item.sensitivity === 'high';
  });
  return JSON.stringify({ evidence: evidence.map(({ id, summary, sensitivity, itemId, polarity }) => ({ ...(input.omitEvidenceIds ? {} : { id }), summary, sensitivity, ...(itemId ? { itemId } : {}), ...(polarity ? { polarity } : {}) })) });
}
