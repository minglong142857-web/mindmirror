import { z } from 'zod';
import { MockProvider } from '../llm/providers/mock';
import { OpenAICompatibleProvider } from '../llm/providers/openai-compatible';
import { OpenAIResponsesProvider } from '../llm/providers/openai-responses';
import { runWithValidationRetry } from '../llm';
import type { ModelProvider, ModelPurpose } from '../llm/types';

export interface ServiceOptions { provider?: ModelProvider; skipProbe?: boolean; consolidationEnabled?: boolean }

export function getProvider(provider?: ModelProvider): ModelProvider {
  if (provider) return provider;
  if (OpenAIResponsesProvider.configured()) return new OpenAIResponsesProvider();
  return process.env.OPENAI_API_KEY && process.env.OPENAI_MODEL ? new OpenAICompatibleProvider() : new MockProvider();
}

/**
 * True only when a real external provider is configured (never for the local Mock).
 * Used to decide whether LLM-assisted enhancement paths should be attempted at all;
 * when false, callers must silently use their deterministic local fallback instead.
 */
export function realProviderConfigured(): boolean {
  if (OpenAIResponsesProvider.configured()) return true;
  return Boolean(process.env.OPENAI_API_KEY && process.env.OPENAI_MODEL);
}

export function runStructured<T>(provider: ModelProvider, purpose: ModelPurpose, input: unknown, schema: z.ZodType<T>): Promise<T> {
  return runWithValidationRetry((attempt, validationError) => {
    const retryInput = attempt === 0 ? input : {
      input,
      validationFeedback: {
        instruction: 'Previous output failed schema validation. Return only JSON with the exact required keys and types.',
        issues: validationError?.issues.map((issue) => ({ path: issue.path.join('.'), code: issue.code, message: issue.message })) ?? [],
      },
    };
    return provider.run(purpose, retryInput, z.unknown());
  }, schema);
}

export const shortText = z.string().trim().min(1).max(12000);
export const reasonText = z.string().trim().max(4000).default('');
