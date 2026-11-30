import type { z } from 'zod';

export const MODEL_PURPOSES = [
  'chat_reply', 'extraction', 'hypothesis_update', 'consolidation', 'probe_design',
  'decision_prediction', 'decision_prediction_rule_first', 'decision_prediction_rule_first_legacy', 'trigger_verification', 'shadow_generation', 'evaluation',
  'neuro_option_mapping',
] as const;
export type ModelPurpose = (typeof MODEL_PURPOSES)[number];

export interface ModelProvider {
  readonly label: string;
  run<T>(purpose: ModelPurpose, input: unknown, schema: z.ZodType<T>): Promise<T>;
}

export interface ProviderRunMeta {
  model?: string;
  effort?: string;
  latencyMs?: number;
  usage?: unknown;
}

export function getProviderRunMeta(provider: ModelProvider): ProviderRunMeta | undefined {
  return 'lastRunMeta' in provider ? provider.lastRunMeta as ProviderRunMeta | undefined : undefined;
}

export function getProviderTelemetry(provider: ModelProvider): unknown {
  const instrumented = provider as ModelProvider & { getTelemetry?: () => unknown; consumeTelemetry?: () => unknown };
  if (instrumented.consumeTelemetry) return instrumented.consumeTelemetry();
  return instrumented.getTelemetry ? instrumented.getTelemetry() : getProviderRunMeta(provider);
}

export class ModelOutputValidationError extends Error {
  constructor() {
    super('Model output did not match the required structured response.');
    this.name = 'ModelOutputValidationError';
  }
}
