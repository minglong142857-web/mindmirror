import { z } from 'zod';
import { extractTokenUsage } from '../../../../core/cost';
import { buildPurposePrompt } from '../prompts';
import type { ModelProvider, ModelPurpose } from '../types';

const responseTextSchema = z.object({
  usage: z.unknown().optional(),
  output_text: z.string().optional(),
  output: z.array(z.object({
    content: z.array(z.object({
      type: z.string().optional(),
      text: z.string().optional(),
    })).optional(),
  })).optional(),
});

export class ResponsesJsonParseError extends Error {
  constructor(readonly rawText: string) {
    super('Responses provider returned non-JSON text output.');
    this.name = 'ResponsesJsonParseError';
  }
}

function parseJsonObjectText(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    const start = text.indexOf('{');
    const end = text.lastIndexOf('}');
    if (start >= 0 && end > start) return JSON.parse(text.slice(start, end + 1));
    throw new ResponsesJsonParseError(text);
  }
}

function extractOutput(envelope: unknown): { text: string; usage?: unknown } {
  const parsed = responseTextSchema.parse(envelope);
  if (parsed.output_text) return { text: parsed.output_text, usage: parsed.usage };
  const parts = (parsed.output ?? []).flatMap((item) => item.content ?? [])
    .filter((part) => typeof part.text === 'string')
    .map((part) => part.text as string);
  if (!parts.length) throw new Error('Responses API returned no text output.');
  return { text: parts.join(''), usage: parsed.usage };
}

export interface ResponsesRunMeta {
  model: string;
  effort: string;
  latencyMs: number;
  usage?: unknown;
}

export interface ResponsesRunResult<T> {
  output: T;
  meta: ResponsesRunMeta;
}

export class OpenAIResponsesProvider implements ModelProvider {
  readonly label = 'OpenAI-compatible Responses API';
  lastRunMeta?: ResponsesRunMeta;
  private telemetry = { calls: 0, inputTokens: 0, outputTokens: 0, totalTokens: 0, latencyMs: 0, purposes: {} as Record<string, number> };
  private readonly apiKey = process.env.RESPONSES_API_KEY ?? process.env.ALTAPI_API_KEY;
  private readonly baseUrl = (process.env.RESPONSES_BASE_URL ?? process.env.ALTAPI_BASE_URL ?? 'https://api.independent-review-api.cc/v1').replace(/\/$/, '');
  private readonly model = process.env.RESPONSES_MODEL ?? process.env.ALTAPI_MODEL ?? 'gpt-6.2-sol';
  private readonly effort = process.env.RESPONSES_EFFORT ?? process.env.ALTAPI_EFFORT ?? 'high';
  private readonly maxOutputTokens = Number(process.env.RESPONSES_MAX_OUTPUT_TOKENS ?? 2400);

  static configured(): boolean {
    return Boolean(process.env.RESPONSES_API_KEY ?? process.env.ALTAPI_API_KEY);
  }

  getTelemetry() {
    return { ...this.telemetry, purposes: { ...this.telemetry.purposes }, lastRun: this.lastRunMeta };
  }

  consumeTelemetry() {
    const snapshot = this.getTelemetry();
    this.telemetry = { calls: 0, inputTokens: 0, outputTokens: 0, totalTokens: 0, latencyMs: 0, purposes: {} };
    return snapshot;
  }


  async run<T>(purpose: ModelPurpose, input: unknown, schema: z.ZodType<T>): Promise<T> {
    return (await this.runWithMeta(purpose, input, schema)).output;
  }

  async runWithMeta<T>(purpose: ModelPurpose, input: unknown, schema: z.ZodType<T>): Promise<ResponsesRunResult<T>> {
    if (!this.apiKey) throw new Error('Responses provider requires RESPONSES_API_KEY or ALTAPI_API_KEY.');
    const startedAt = Date.now();
    const response = await fetch(`${this.baseUrl}/responses`, {
      method: 'POST',
      headers: { authorization: `Bearer ${this.apiKey}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        model: this.model,
        stream: false,
        store: false,
        instructions: 'Return only valid JSON matching the requested schema. Do not use markdown fences.',
        input: [{ type: 'message', role: 'user', content: [{ type: 'input_text', text: buildPurposePrompt(purpose, input) }] }],
        reasoning: { effort: this.effort },
        max_output_tokens: this.maxOutputTokens,
      }),
    });
    if (!response.ok) throw new Error(`Responses provider returned HTTP ${response.status}.`);
    const envelope: unknown = await response.json();
    const extracted = extractOutput(envelope);
    const output = schema.parse(parseJsonObjectText(extracted.text.trim()));
    const meta = { model: this.model, effort: this.effort, latencyMs: Date.now() - startedAt, usage: extracted.usage };
    this.lastRunMeta = meta;
    const tokens = extractTokenUsage(meta.usage);
    this.telemetry.calls += 1;
    this.telemetry.inputTokens += tokens.inputTokens;
    this.telemetry.outputTokens += tokens.outputTokens;
    this.telemetry.totalTokens += tokens.totalTokens;
    this.telemetry.latencyMs += meta.latencyMs;
    this.telemetry.purposes[purpose] = (this.telemetry.purposes[purpose] ?? 0) + 1;
    return { output, meta };
  }
}
