import type { z } from 'zod';
import { z as zod } from 'zod';
import { buildPurposePrompt } from '../prompts';
import type { ModelProvider, ModelPurpose } from '../types';

export class MockProvider implements ModelProvider {
  readonly label = 'Local deterministic mock (not real AI modeling)';

  async run<T>(purpose: ModelPurpose, input: unknown, schema: z.ZodType<T>): Promise<T> {
    void buildPurposePrompt(purpose, input);
    const candidate = mockResult(purpose, input);
    return schema.parse(candidate);
  }
}

function mockResult(purpose: ModelPurpose, input: unknown): unknown {
  switch (purpose) {
    case 'chat_reply': return { reply: 'I can help explore that, while keeping this as a tentative understanding.', suggestedFollowUp: null };
    case 'extraction': return { hypotheses: [] };
    case 'hypothesis_update': return { updates: [] };
    case 'consolidation': return { rules: [], notes: 'Local mock-only placeholder; no consolidation was performed.' };
    case 'probe_design': return { bestProbe: 'Can you share one recent example?', why: 'A concrete example can clarify the context.', targetItemIds: [], expectedSignal: 'Whether the pattern also appears in a specific situation.' };
    case 'decision_prediction': {
      const parsed = zod.object({ scenario: zod.object({ options: zod.array(zod.string()) }) }).safeParse(input);
      const choice = parsed.success ? parsed.data.scenario.options[0] ?? '' : '';
      return { predictedChoice: choice, predictedReason: 'Mock placeholder reason: the first supplied option is used for demonstration; no personalized modeling was performed.', confidence: 0.05, usedItemIds: [], uncertaintyNote: 'Local mock-only placeholder; this is not a real prediction.' };
    }
    case 'decision_prediction_rule_first': {
      const parsed = zod.object({ scenario: zod.object({ options: zod.array(zod.string()) }) }).safeParse(input);
      const choice = parsed.success ? parsed.data.scenario.options[0] ?? '' : '';
      return { applicableRule: 'Mock placeholder rule', triggerConditions: 'Mock trigger', ruleItemId: '', affectedPartyPresent: false, affectedPartyEvidence: '', complianceInterest: { claim: false, scenarioEvidence: '', inferenceChain: '', confidence: 'weak_inference' }, predictedChoice: choice, predictedReason: 'Mock placeholder reason: the first supplied option is used for demonstration; no personalized modeling was performed.', confidence: 0.05, usedItemIds: [], uncertaintyNote: 'Local mock-only placeholder; this is not a real prediction.' };
    }
    case 'decision_prediction_rule_first_legacy': {
      const parsedLegacy = zod.object({ scenario: zod.object({ options: zod.array(zod.string()) }) }).safeParse(input);
      const legacyChoice = parsedLegacy.success ? parsedLegacy.data.scenario.options[0] ?? '' : '';
      return { applicableRule: 'Mock placeholder rule', triggerConditions: 'Mock trigger', ruleItemId: '', affectedPartyPresent: false, affectedPartyEvidence: '', complianceInterest: { claim: false, scenarioEvidence: '', inferenceChain: '', confidence: 'weak_inference' }, predictedChoice: legacyChoice, predictedReason: 'Mock placeholder reason: the first supplied option is used for demonstration; no personalized modeling was performed.', confidence: 0.05, usedItemIds: [], uncertaintyNote: 'Local mock-only placeholder; this is not a real prediction.' };
    }
    case 'trigger_verification': return { affectedParty: { verdict: 'insufficient_evidence', evidence: '', rationale: 'Local mock-only placeholder; no real verification was performed.' }, complianceInterest: { verdict: 'insufficient_evidence', evidence: '', rationale: 'Local mock-only placeholder; no real verification was performed.' }, pollutionDetected: false };
    case 'shadow_generation': return { draft: '', styleNotes: [], uncertainties: ['Local mock; no personalized modeling was performed.'] };
    case 'evaluation': return { choiceCorrect: false, reasonScore: 0, mainMismatch: 'No model evaluation was performed.', suggestedModelUpdate: '', newEvidence: [] };
    case 'neuro_option_mapping': {
      // Deterministic mid-range placeholder coordinates; NOT real neuroeconomic language understanding.
      const neutral = { gain: 1.6, probGain: 0.72, loss: 0.45, probLoss: 0.22, ambiguity: 0.3, delayDays: 3, reversibility: 0.6, sys1Cue: 0 };
      return { optionA: { ...neutral, sys1Cue: 0.1 }, optionB: { ...neutral, sys1Cue: -0.1 } };
    }
  }
}
