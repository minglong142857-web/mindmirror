import { z } from 'zod';
import { sameCanonicalAction } from '../../../core/consolidation';

export const chatReplySchema = z.object({ reply: z.string(), suggestedFollowUp: z.string().nullable() });
export const extractionSchema = z.object({
  hypotheses: z.array(z.object({ claim: z.string(), category: z.string(), scope: z.string(), confidence: z.number().min(0).max(1), evidenceQuote: z.string(), polarity: z.enum(['support', 'counter', 'context']) })),
});
export const hypothesisUpdateSchema = z.object({
  updates: z.array(z.object({ itemId: z.string(), claim: z.string().optional(), scope: z.string().optional(), status: z.enum(['hypothesis', 'supported', 'confirmed', 'disputed', 'rejected', 'expired']), confidence: z.number().min(0).max(1), explanation: z.string() })),
});
const canonicalPolaritySchema = z.enum(['positive', 'negative']);
const consolidationRuleSchema = z.object({
  canonicalItemId: z.string().default(''),
  ruleKey: z.string().min(1),
  statement: z.string().min(1),
  primaryTrigger: z.string().min(1),
  primaryAction: z.string().min(1),
  primaryPolarity: canonicalPolaritySchema,
  exceptions: z.array(z.object({
    trigger: z.string().min(1),
    action: z.string().min(1),
    polarity: canonicalPolaritySchema,
    triggerConditions: z.array(z.object({
      condition: z.string().min(1),
      requiredState: z.enum(['present', 'absent']),
    })).default([]),
  })).default([]),
  boundary: z.string().default(''),
  confidence: z.number().min(0).max(1),
  evidence: z.array(z.object({ evidenceId: z.string().min(1), polarity: z.enum(['support', 'counter', 'context']), note: z.string().default('') })).default([]),
  mergedItemIds: z.array(z.string()).default([]),
  supersededItemIds: z.array(z.string()).default([]),
}).superRefine((rule, context) => {
  rule.exceptions.forEach((exception, index) => {
    if (exception.polarity === rule.primaryPolarity && sameCanonicalAction(exception.action, rule.primaryAction)) {
      context.addIssue({
        code: 'custom',
        path: ['exceptions', index, 'action'],
        message: 'An exception with the same polarity must prescribe an operationally different action from the primary rule. Same-action fallback behavior is the primary rule or a non-activation boundary, not an exception.',
      });
    }
  });
});

export const consolidationSchema = z.object({
  rules: z.array(consolidationRuleSchema).max(8),
  notes: z.string().default(''),
});
export const probeDesignSchema = z.object({ bestProbe: z.string(), why: z.string(), targetItemIds: z.array(z.string()), expectedSignal: z.string() });
export const decisionPredictionSchema = z.object({
  predictedReason: z.string(), predictedChoice: z.string(), confidence: z.number().min(0).max(1), usedItemIds: z.array(z.string()), uncertaintyNote: z.string(),
});
export const complianceInterestSchema = z.object({
  claim: z.boolean().catch(false), scenarioEvidence: z.string().catch(''), inferenceChain: z.string().catch(''), confidence: z.enum(['explicit', 'strong_inference', 'weak_inference']).catch('weak_inference'),
});
// Keep the schema order aligned with the prompt contract: identify the rule and reason through it
// before emitting the final choice. The emitted prompt contract is the behavioral interface.
export const decisionRuleFirstSchema = z.object({
  applicableRule: z.string().catch(''), triggerConditions: z.string().catch(''), ruleItemId: z.string().catch(''), affectedPartyPresent: z.boolean().catch(false), affectedPartyEvidence: z.string().catch(''),
  complianceInterest: complianceInterestSchema.catch({ claim: false, scenarioEvidence: '', inferenceChain: '', confidence: 'weak_inference' }),
  predictedReason: z.string(), predictedChoice: z.string(), confidence: z.number().min(0).max(1), usedItemIds: z.array(z.string()), uncertaintyNote: z.string(),
});
export const triggerFieldVerificationSchema = z.object({
  verdict: z.enum(['supported', 'contradicted', 'insufficient_evidence']).catch('insufficient_evidence'), evidence: z.string().catch(''), rationale: z.string().catch(''),
});
export const triggerVerificationSchema = z.object({
  affectedParty: triggerFieldVerificationSchema,
  complianceInterest: triggerFieldVerificationSchema,
  pollutionDetected: z.boolean().catch(false),
  inferenceChainAssessment: z.object({
    mode: z.enum(['direct_evidence', 'inference_chain']),
    chainValidity: z.enum(['valid', 'invalid', 'unsupported_leap']).optional(),
    chainReasoning: z.string().catch(''),
  }).optional(),
});
export const shadowGenerationSchema = z.object({ draft: z.string(), styleNotes: z.array(z.string()), uncertainties: z.array(z.string()) });
export const evaluationSchema = z.object({
  choiceCorrect: z.boolean(), reasonScore: z.number().min(0).max(1), mainMismatch: z.string(), suggestedModelUpdate: z.string(), newEvidence: z.array(z.string()),
});
export const neuroOptionCoordinatesSchema = z.object({
  gain: z.number().min(0).max(4),
  probGain: z.number().min(0).max(1),
  loss: z.number().min(0).max(4),
  probLoss: z.number().min(0).max(1),
  ambiguity: z.number().min(0).max(1),
  delayDays: z.number().min(0).max(365),
  reversibility: z.number().min(0).max(1),
  sys1Cue: z.number().min(-1).max(1),
});
export const neuroOptionMappingSchema = z.object({
  optionA: neuroOptionCoordinatesSchema,
  optionB: neuroOptionCoordinatesSchema,
});

export const purposeSchemas = {
  chat_reply: chatReplySchema,
  extraction: extractionSchema,
  hypothesis_update: hypothesisUpdateSchema,
  consolidation: consolidationSchema,
  probe_design: probeDesignSchema,
  decision_prediction: decisionPredictionSchema,
  decision_prediction_rule_first: decisionRuleFirstSchema,
  decision_prediction_rule_first_legacy: decisionRuleFirstSchema,
  trigger_verification: triggerVerificationSchema,
  shadow_generation: shadowGenerationSchema,
  evaluation: evaluationSchema,
  neuro_option_mapping: neuroOptionMappingSchema,
} as const;
