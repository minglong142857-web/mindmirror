import type { z } from 'zod';
import { ZodError } from 'zod';
import { ModelOutputValidationError } from './types';

export async function runWithValidationRetry<T>(
  run: (attempt: number, validationError?: ZodError) => Promise<unknown>,
  schema: z.ZodType<T>,
): Promise<T> {
  let validationError: ZodError | undefined;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    let output: unknown;
    try {
      output = await run(attempt, validationError);
    } catch (error) {
      if (!(error instanceof ModelOutputValidationError)) throw error;
      continue;
    }
    try {
      return schema.parse(output);
    } catch (error) {
      if (!(error instanceof ZodError)) throw error;
      validationError = error;
    }
  }
  throw new ModelOutputValidationError();
}

export { purposeSchemas } from './schemas';
export { buildModelContext } from './context';
export { buildPurposePrompt } from './prompts';
export type { ModelProvider, ModelPurpose } from './types';
