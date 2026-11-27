import type { z } from 'zod';
import { buildPurposePrompt } from '../prompts';
import type { ModelProvider, ModelPurpose } from '../types';

export class MockProvider implements ModelProvider {
  readonly label = 'Local deterministic mock (not real AI modeling)';

  async run<T>(purpose: ModelPurpose, input: unknown, schema: z.ZodType<T>): Promise<T> {
    void buildPurposePrompt(purpose, input);
    const candidate = mockResult(purpose);
    return schema.parse(candidate);
  }
}

function mockResult(purpose: ModelPurpose): unknown {
  switch (purpose) {
    case 'chat_reply': return { reply: 'I can help explore that, while keeping this as a tentative understanding.', suggestedFollowUp: null };
    case 'extraction': return { hypotheses: [] };
    case 'hypothesis_update': return { updates: [] };
    case 'probe_design': return { bestProbe: 'Can you share one recent example?', why: 'A concrete example can clarify the context.', targetItemIds: [], expectedSignal: 'Whether the pattern also appears in a specific situation.' };
    case 'decision_prediction': return { predictedChoice: '', predictedReason: 'Insufficient evidence to infer a reason.', confidence: 0.25, usedItemIds: [], uncertaintyNote: 'Local mock; this is not a real prediction.' };
    case 'shadow_generation': return { draft: '', styleNotes: [], uncertainties: ['Local mock; no personalized modeling was performed.'] };
    case 'evaluation': return { choiceCorrect: false, reasonScore: 0, mainMismatch: 'No model evaluation was performed.', suggestedModelUpdate: '', newEvidence: [] };
  }
}
