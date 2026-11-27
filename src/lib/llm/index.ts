import type { z } from 'zod';
import { ModelOutputValidationError } from './types';

export async function runWithValidationRetry<T>(
  run: () => Promise<unknown>,
  schema: z.ZodType<T>,
): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      return schema.parse(await run());
    } catch (error) {
      lastError = error;
    }
  }
  void lastError;
  throw new ModelOutputValidationError();
}

export { purposeSchemas } from './schemas';
export { buildModelContext } from './context';
export { buildPurposePrompt } from './prompts';
export type { ModelProvider, ModelPurpose } from './types';
