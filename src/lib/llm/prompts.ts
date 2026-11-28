import type { ModelPurpose } from './types';

const instructions: Record<ModelPurpose, string> = {
  chat_reply: 'Reply helpfully and cautiously. Do not turn a single statement into a stable personality claim.',
  extraction: 'Extract tentative, evidence-linked hypotheses. Distinguish direct statements from inference; keep confidence conservative.',
  hypothesis_update: 'Update only the supplied hypotheses from new evidence. Explicit denial means rejected; counter-evidence means disputed.',
  probe_design: 'Choose one concise question that best distinguishes the supplied competing hypotheses.',
  decision_prediction: 'Predict only from the supplied context. Lower confidence when evidence is sparse and state uncertainty. When evidence informs the prediction, include its itemId in usedItemIds.',
  decision_prediction_rule_first: 'Predict only from the supplied context. Before choosing, identify the single user rule that applies to this scenario, its trigger conditions, and the exact itemId for that rule. Before applying any stakeholder/compliance exception, answer two checklist fields: affectedPartyPresent means a real affected party other than the decision-maker exists; affectedPartyComplianceInterest means that party has a compliance, rights, safety, or institutional-risk interest. If the scenario text does not explicitly mention a fact, answer false. Every true answer must copy an exact supporting quote from the scenario into the matching evidence field; use an empty string for false answers. Apply such an exception only when both are true and evidence-backed; otherwise use the broader rule or abstain. Then make the choice by applying that rule even when it conflicts with generic common sense. Lower confidence when evidence is sparse or the trigger match is uncertain. Include the same itemId and any supporting itemIds in usedItemIds. If no user rule applies, use empty strings for applicableRule, triggerConditions, and ruleItemId rather than null.',
  shadow_generation: 'Draft a useful response using only supplied style context. Mark uncertain style choices; do not act externally.',
  evaluation: 'Compare prediction or draft against the user outcome. Be specific, restrained, and suggest evidence-backed updates only.',
};
const contracts: Record<ModelPurpose, string> = {
  chat_reply: '{"reply": string, "suggestedFollowUp": string|null}',
  extraction: '{"hypotheses": [{"claim": string, "category": string, "scope": string, "confidence": number, "evidenceQuote": string, "polarity": "support"|"counter"|"context"}]}',
  hypothesis_update: '{"updates": [{"itemId": string, "claim"?: string, "scope"?: string, "status": "hypothesis"|"supported"|"confirmed"|"disputed"|"rejected"|"expired", "confidence": number, "explanation": string}]}',
  probe_design: '{"bestProbe": string, "why": string, "targetItemIds": string[], "expectedSignal": string}',
  decision_prediction: '{"predictedChoice": string, "predictedReason": string, "confidence": number, "usedItemIds": string[], "uncertaintyNote": string}',
  decision_prediction_rule_first: '{"applicableRule": string, "triggerConditions": string, "ruleItemId": string, "affectedPartyPresent": boolean, "affectedPartyComplianceInterest": boolean, "affectedPartyEvidence": string, "affectedPartyComplianceEvidence": string, "predictedChoice": string, "predictedReason": string, "confidence": number, "usedItemIds": string[], "uncertaintyNote": string}',
  shadow_generation: '{"draft": string, "styleNotes": string[], "uncertainties": string[]}',
  evaluation: '{"choiceCorrect": boolean, "reasonScore": number, "mainMismatch": string, "suggestedModelUpdate": string, "newEvidence": string[]}',
};

export function buildPurposePrompt(purpose: ModelPurpose, input: unknown): string {
  return `${instructions[purpose]}\nReturn only one JSON object with exactly these top-level keys and value types: ${contracts[purpose]}\nDo not use snake_case aliases, markdown fences, explanations, or extra keys.\n\nInput:\n${JSON.stringify(input)}`;
}
