export interface TokenUsage { inputTokens: number; outputTokens: number; totalTokens: number }

export function extractTokenUsage(usage: unknown): TokenUsage {
  const row = usage && typeof usage === 'object' ? usage as Record<string, unknown> : {};
  const numberAt = (key: string) => typeof row[key] === 'number' ? row[key] as number : 0;
  const inputTokens = numberAt('input_tokens') || numberAt('prompt_tokens');
  const outputTokens = numberAt('output_tokens') || numberAt('completion_tokens');
  return { inputTokens, outputTokens, totalTokens: numberAt('total_tokens') || inputTokens + outputTokens };
}

export function estimateTextCost(input: TokenUsage, pricing: { inputUsdPerMillion: number; outputUsdPerMillion: number; cnyPerUsd?: number }) {
  const usd = input.inputTokens / 1e6 * pricing.inputUsdPerMillion + input.outputTokens / 1e6 * pricing.outputUsdPerMillion;
  return { usd: Number(usd.toFixed(8)), cny: Number((usd * (pricing.cnyPerUsd ?? 7.2)).toFixed(8)) };
}
