import { z } from 'zod';
import { MockProvider } from '../llm/providers/mock';
import { OpenAICompatibleProvider } from '../llm/providers/openai-compatible';
import { OpenAIResponsesProvider } from '../llm/providers/openai-responses';
import { runWithValidationRetry } from '../llm';
import type { ModelProvider, ModelPurpose } from '../llm/types';

export interface ServiceOptions { provider?: ModelProvider }

export function getProvider(provider?: ModelProvider): ModelProvider {
  if (provider) return provider;
  if (OpenAIResponsesProvider.configured()) return new OpenAIResponsesProvider();
  return process.env.OPENAI_API_KEY && process.env.OPENAI_MODEL ? new OpenAICompatibleProvider() : new MockProvider();
}

export function runStructured<T>(provider: ModelProvider, purpose: ModelPurpose, input: unknown, schema: z.ZodType<T>): Promise<T> {
  return runWithValidationRetry(() => provider.run(purpose, input, z.unknown()), schema);
}

export const shortText = z.string().trim().min(1).max(12000);
export const reasonText = z.string().trim().max(4000).default('');
