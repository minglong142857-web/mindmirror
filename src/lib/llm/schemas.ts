import { z } from 'zod';

export const chatReplySchema = z.object({ reply: z.string(), suggestedFollowUp: z.string().nullable() });
export const extractionSchema = z.object({
  hypotheses: z.array(z.object({ claim: z.string(), category: z.string(), scope: z.string(), confidence: z.number().min(0).max(1), evidenceQuote: z.string(), polarity: z.enum(['support', 'counter', 'context']) })),
});
export const hypothesisUpdateSchema = z.object({
  updates: z.array(z.object({ itemId: z.string(), claim: z.string().optional(), scope: z.string().optional(), status: z.enum(['hypothesis', 'supported', 'confirmed', 'disputed', 'rejected', 'expired']), confidence: z.number().min(0).max(1), explanation: z.string() })),
});
export const probeDesignSchema = z.object({ bestProbe: z.string(), why: z.string(), targetItemIds: z.array(z.string()), expectedSignal: z.string() });
export const decisionPredictionSchema = z.object({
  predictedChoice: z.string(), predictedReason: z.string(), confidence: z.number().min(0).max(1), usedItemIds: z.array(z.string()), uncertaintyNote: z.string(),
});
export const decisionRuleFirstSchema = decisionPredictionSchema.extend({
  applicableRule: z.string().catch(''), triggerConditions: z.string().catch(''), ruleItemId: z.string().catch(''), affectedPartyPresent: z.boolean().catch(false), affectedPartyComplianceInterest: z.boolean().catch(false), affectedPartyEvidence: z.string().catch(''), affectedPartyComplianceEvidence: z.string().catch(''),
});
export const shadowGenerationSchema = z.object({ draft: z.string(), styleNotes: z.array(z.string()), uncertainties: z.array(z.string()) });
export const evaluationSchema = z.object({
  choiceCorrect: z.boolean(), reasonScore: z.number().min(0).max(1), mainMismatch: z.string(), suggestedModelUpdate: z.string(), newEvidence: z.array(z.string()),
});

export const purposeSchemas = {
  chat_reply: chatReplySchema,
  extraction: extractionSchema,
  hypothesis_update: hypothesisUpdateSchema,
  probe_design: probeDesignSchema,
  decision_prediction: decisionPredictionSchema,
  decision_prediction_rule_first: decisionRuleFirstSchema,
  shadow_generation: shadowGenerationSchema,
  evaluation: evaluationSchema,
} as const;
