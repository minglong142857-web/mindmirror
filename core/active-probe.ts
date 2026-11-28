export interface ProbeHypothesis {
  id: string;
  confidence: number;
  evidenceCount?: number;
  status?: string;
  lastProbedAt?: string | null;
}

export interface ProbeCandidate {
  question: string;
  targetItemIds: string[];
  expectedSignal?: string;
  cost?: number;
  sensitivity?: 'low' | 'medium' | 'high';
}

export interface ProbeScore {
  score: number;
  uncertaintyValue: number;
  scarcityValue: number;
  costPenalty: number;
  sensitivityPenalty: number;
  repetitionPenalty: number;
}

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));
const round = (value: number) => Number(value.toFixed(6));

export function hypothesisUncertainty(confidence: number): number {
  return round(1 - Math.abs(2 * clamp01(confidence) - 1));
}

export function scoreProbeCandidate(input: {
  hypotheses: ProbeHypothesis[];
  probe: ProbeCandidate;
  now?: Date;
  repetitionWindowHours?: number;
}): ProbeScore {
  const byId = new Map(input.hypotheses.map((item) => [item.id, item]));
  const targets = input.probe.targetItemIds.flatMap((id) => byId.has(id) ? [byId.get(id)!] : []);
  if (!targets.length || !input.probe.question.trim()) {
    return { score: 0, uncertaintyValue: 0, scarcityValue: 0, costPenalty: 1, sensitivityPenalty: 0, repetitionPenalty: 0 };
  }
  const uncertaintyValue = targets.reduce((sum, item) => sum + hypothesisUncertainty(item.confidence), 0) / targets.length;
  const scarcityValue = targets.reduce((sum, item) => sum + 1 / (1 + Math.max(0, item.evidenceCount ?? 0)), 0) / targets.length;
  const costPenalty = clamp01(input.probe.cost ?? 0.2);
  const sensitivityPenalty = input.probe.sensitivity === 'high' ? 1 : input.probe.sensitivity === 'medium' ? 0.35 : 0;
  const now = input.now ?? new Date();
  const windowMs = (input.repetitionWindowHours ?? 24) * 3600_000;
  const repetitionPenalty = targets.some((item) => item.lastProbedAt && now.getTime() - new Date(item.lastProbedAt).getTime() < windowMs) ? 0.5 : 0;
  const score = (0.65 * uncertaintyValue + 0.35 * scarcityValue) * (1 - costPenalty) * (1 - sensitivityPenalty) * (1 - repetitionPenalty);
  return { score: round(score), uncertaintyValue: round(uncertaintyValue), scarcityValue: round(scarcityValue), costPenalty, sensitivityPenalty, repetitionPenalty };
}

export function chooseProbe(input: {
  hypotheses: ProbeHypothesis[];
  candidates: ProbeCandidate[];
  minScore?: number;
  now?: Date;
}): { decision: 'probe' | 'abstain'; best?: { probe: ProbeCandidate; score: ProbeScore }; reason: string; ranked: Array<{ probe: ProbeCandidate; score: ProbeScore }> } {
  const ranked = input.candidates
    .map((probe) => ({ probe, score: scoreProbeCandidate({ hypotheses: input.hypotheses, probe, now: input.now }) }))
    .sort((a, b) => b.score.score - a.score.score);
  const best = ranked[0];
  const minScore = input.minScore ?? 0.12;
  if (!best || best.score.score < minScore) return { decision: 'abstain', reason: 'No probe has enough expected information gain after cost, sensitivity, and repetition penalties.', ranked };
  return { decision: 'probe', best, reason: 'Selected the highest expected information gain probe.', ranked };
}
