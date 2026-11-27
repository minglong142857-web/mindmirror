import type { z } from 'zod';

export const MODEL_PURPOSES = [
  'chat_reply', 'extraction', 'hypothesis_update', 'probe_design',
  'decision_prediction', 'shadow_generation', 'evaluation',
] as const;
export type ModelPurpose = (typeof MODEL_PURPOSES)[number];

export interface ModelProvider {
  readonly label: string;
  run<T>(purpose: ModelPurpose, input: unknown, schema: z.ZodType<T>): Promise<T>;
}

export class ModelOutputValidationError extends Error {
  constructor() {
    super('Model output did not match the required structured response.');
    this.name = 'ModelOutputValidationError';
  }
}
