import type { z } from 'zod';
import { ZodError } from 'zod';
import { ModelOutputValidationError } from './types';

export async function runWithValidationRetry<T>(
  run: () => Promise<unknown>,
  schema: z.ZodType<T>,
): Promise<T> {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const output = await run();
    try {
      return schema.parse(output);
    } catch (error) {
      if (!(error instanceof ZodError)) throw error;
    }
  }
  throw new ModelOutputValidationError();
}

export { purposeSchemas } from './schemas';
export { buildModelContext } from './context';
export { buildPurposePrompt } from './prompts';
export type { ModelProvider, ModelPurpose } from './types';
