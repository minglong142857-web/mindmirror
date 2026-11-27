import type { ModelPurpose } from './types';

const instructions: Record<ModelPurpose, string> = {
  chat_reply: 'Reply helpfully and cautiously. Do not turn a single statement into a stable personality claim.',
  extraction: 'Extract tentative, evidence-linked hypotheses. Distinguish direct statements from inference; keep confidence conservative.',
  hypothesis_update: 'Update only the supplied hypotheses from new evidence. Explicit denial means rejected; counter-evidence means disputed.',
  probe_design: 'Choose one concise question that best distinguishes the supplied competing hypotheses.',
  decision_prediction: 'Predict only from the supplied context. Lower confidence when evidence is sparse and state uncertainty.',
  shadow_generation: 'Draft a useful response using only supplied style context. Mark uncertain style choices; do not act externally.',
  evaluation: 'Compare prediction or draft against the user outcome. Be specific, restrained, and suggest evidence-backed updates only.',
};

export function buildPurposePrompt(purpose: ModelPurpose, input: unknown): string {
  return `${instructions[purpose]}\nReturn only JSON matching the required response schema.\n\nInput:\n${JSON.stringify(input)}`;
}
