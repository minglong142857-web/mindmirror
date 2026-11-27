import { existsSync, readFileSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { z } from 'zod';
import { purposeSchemas } from '../src/lib/llm/schemas';
import { OpenAIResponsesProvider, ResponsesJsonParseError } from '../src/lib/llm/providers/openai-responses';
import type { ModelPurpose } from '../src/lib/llm/types';

function loadDotEnv(path = '.env') {
  if (!existsSync(path)) return;
  for (const line of readFileSync(path, 'utf8').split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (!match || line.trim().startsWith('#')) continue;
    const [, key, raw] = match;
    if (process.env[key]) continue;
    process.env[key] = raw.replace(/^['"]|['"]$/g, '');
  }
}

const syntheticEvidence = 'The researcher repeatedly prefers evidence-backed narrow validation over broad claims, but acts quickly in familiar incident response.';
const cases: Record<ModelPurpose, unknown> = {
  chat_reply: { message: 'What should I verify first?', context: { evidence: [{ id: 'synthetic-1', summary: syntheticEvidence, sensitivity: 'low' }] } },
  extraction: { text: 'When work is uncertain, I usually list unknowns before committing. In familiar incidents, however, I act immediately and check afterwards.' },
  hypothesis_update: { hypotheses: [{ itemId: 'h1', claim: 'Prefers planning under uncertainty', status: 'hypothesis', confidence: 0.4 }], newEvidence: syntheticEvidence },
  probe_design: { competingHypotheses: [{ itemId: 'h1', claim: 'Always plans before acting' }, { itemId: 'h2', claim: 'Plans only when the domain is unfamiliar' }], evidenceSummary: syntheticEvidence },
  decision_prediction: {
    scenario: { title: 'Synthetic provider contract check', prompt: 'A cautious researcher has only one weekend. Should they ship a broad demo or a small verified benchmark?', options: ['ship broad demo', 'ship small verified benchmark'] },
    context: { evidence: [{ id: 'synthetic-1', summary: syntheticEvidence, sensitivity: 'low' }] },
  },
  shadow_generation: { task: 'Write a two-sentence project update.', styleContext: ['concise', 'evidence-first', 'plain language'] },
  evaluation: { prediction: { choice: 'ship small verified benchmark', reason: 'Evidence-backed narrow validation is preferred.', confidence: 0.8 }, outcome: { choice: 'ship small verified benchmark', reason: 'A narrow benchmark can be verified within the weekend.' } },
};

function numericUsage(usage: unknown, key: 'input_tokens' | 'output_tokens'): number {
  if (!usage || typeof usage !== 'object') return 0;
  const value = (usage as Record<string, unknown>)[key];
  return typeof value === 'number' ? value : 0;
}

function estimateCost(inputTokens: number, outputTokens: number, baseUrl: string) {
  const isindependent-review = baseUrl.includes('independent-review-api');
  const inputPerMillionUsd = Number(process.env.RESPONSES_INPUT_USD_PER_MILLION ?? (isindependent-review ? 0.5 : 0));
  const outputPerMillionUsd = Number(process.env.RESPONSES_OUTPUT_USD_PER_MILLION ?? (isindependent-review ? 2.5 : 0));
  const cnyPerUsd = Number(process.env.RESPONSES_CNY_PER_USD ?? 7.2);
  if (!inputPerMillionUsd && !outputPerMillionUsd) return null;
  const usd = inputTokens / 1e6 * inputPerMillionUsd + outputTokens / 1e6 * outputPerMillionUsd;
  return { pricingAssumption: 'simple-estimate-not-invoice', usd: Number(usd.toFixed(8)), cny: Number((usd * cnyPerUsd).toFixed(8)), inputPerMillionUsd, outputPerMillionUsd, cnyPerUsd };
}

async function main() {
  loadDotEnv();
  const live = process.argv.includes('--live');
  const all = process.argv.includes('--all');
  const purposeArg = process.argv.find((arg) => arg.startsWith('--purpose='))?.split('=')[1] as ModelPurpose | undefined;
  const purposes = all ? Object.keys(purposeSchemas) as ModelPurpose[] : [purposeArg ?? 'decision_prediction'];
  const repeat = Math.max(1, Number(process.argv.find((arg) => arg.startsWith('--repeat='))?.split('=')[1] ?? 1));
  if (!Number.isInteger(repeat) || repeat > 20) throw new Error('--repeat must be an integer from 1 to 20.');
  const provider = new OpenAIResponsesProvider();
  const config = {
    baseUrl: process.env.RESPONSES_BASE_URL ?? process.env.ALTAPI_BASE_URL ?? 'https://api.independent-review-api.cc/v1',
    model: process.env.RESPONSES_MODEL ?? process.env.ALTAPI_MODEL ?? 'gpt-6.2-sol',
    effort: process.env.RESPONSES_EFFORT ?? process.env.ALTAPI_EFFORT ?? 'high',
    keyConfigured: OpenAIResponsesProvider.configured(),
    live,
    purposes,
    repeat,
  };
  if (!live) {
    process.stdout.write(`${JSON.stringify({ mode: 'dry-run', config, inputs: Object.fromEntries(purposes.map((purpose) => [purpose, cases[purpose]])) }, null, 2)}\n`);
    return;
  }
  if (!config.keyConfigured) throw new Error('Missing RESPONSES_API_KEY or ALTAPI_API_KEY.');
  const startedAt = new Date();
  type CheckResult =
    | { purpose: ModelPurpose; repetition: number; success: true; output: unknown; meta: { model: string; effort: string; latencyMs: number; usage?: unknown } }
    | { purpose: ModelPurpose; repetition: number; success: false; error: string; rawOutputPreview?: string };
  const results: CheckResult[] = [];
  for (const purpose of purposes) {
    for (let repetition = 1; repetition <= repeat; repetition += 1) {
      try {
        const { output, meta } = await provider.runWithMeta(purpose, cases[purpose], purposeSchemas[purpose] as z.ZodType<unknown>);
        results.push({ purpose, repetition, success: true, output, meta });
      } catch (error) {
        results.push({
          purpose,
          repetition,
          success: false,
          error: error instanceof Error ? error.message : String(error),
          ...(error instanceof ResponsesJsonParseError ? { rawOutputPreview: error.rawText.slice(0, 1000) } : {}),
        });
      }
    }
  }
  const totals = results.reduce((sum, row) => ({
    inputTokens: sum.inputTokens + numericUsage(row.success ? row.meta.usage : undefined, 'input_tokens'),
    outputTokens: sum.outputTokens + numericUsage(row.success ? row.meta.usage : undefined, 'output_tokens'),
    latencyMs: sum.latencyMs + (row.success ? row.meta.latencyMs : 0),
  }), { inputTokens: 0, outputTokens: 0, latencyMs: 0 });
  const report = {
    mode: 'live', startedAt: startedAt.toISOString(), config,
    successCount: results.filter((row) => row.success).length,
    failureCount: results.filter((row) => !row.success).length,
    totals: { ...totals, estimatedCost: estimateCost(totals.inputTokens, totals.outputTokens, config.baseUrl) },
    byPurpose: Object.fromEntries(purposes.map((purpose) => {
      const rows = results.filter((row) => row.purpose === purpose);
      const successes = rows.filter((row) => row.success);
      return [purpose, {
        attempts: rows.length,
        successes: successes.length,
        successRate: rows.length ? successes.length / rows.length : null,
        meanLatencyMs: successes.length ? Math.round(successes.reduce((sum, row) => sum + row.meta.latencyMs, 0) / successes.length) : null,
        inputTokens: successes.reduce((sum, row) => sum + numericUsage(row.meta.usage, 'input_tokens'), 0),
        outputTokens: successes.reduce((sum, row) => sum + numericUsage(row.meta.usage, 'output_tokens'), 0),
      }];
    })),
    results,
  };
  await mkdir('evals/results', { recursive: true });
  const path = `evals/results/responses-provider-${startedAt.toISOString().replace(/[:.]/g, '-')}.json`;
  await writeFile(path, `${JSON.stringify(report, null, 2)}\n`);
  process.stdout.write(`${JSON.stringify({ ...report, reportPath: path }, null, 2)}\n`);
  if (report.failureCount) process.exitCode = 1;
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
