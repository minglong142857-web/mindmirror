import { z } from 'zod';
import { extractTokenUsage } from '../../../../core/cost';
import { buildPurposePrompt } from '../prompts';
import { ModelOutputValidationError, type ModelProvider, type ModelPurpose } from '../types';

function positiveNumberEnv(name: string, fallback: number) {
  const configured = Number(process.env[name] ?? fallback);
  return Number.isFinite(configured) && configured > 0 ? configured : fallback;
}

function requestTimeoutMs() {
  return positiveNumberEnv('MINDMIRROR_PROVIDER_TIMEOUT_MS', 120000);
}

function maxCompletionTokens() {
  const raw = process.env.MINDMIRROR_PROVIDER_MAX_COMPLETION_TOKENS;
  if (raw === undefined || raw === '') return 16384;
  const configured = Number(raw);
  return Number.isFinite(configured) && configured >= 0 ? configured : 16384;
}

function thinkingBudget() {
  return positiveNumberEnv('MINDMIRROR_PROVIDER_THINKING_BUDGET', 0);
}

function responseErrorMessage(status: number, body: string) {
  const detail = body.replace(/\s+/g, ' ').trim().slice(0, 500);
  return `OpenAI-compatible provider returned HTTP ${status}.${detail ? ` ${detail}` : ''}`;
}

export class OpenAICompatibleProvider implements ModelProvider {
  readonly label = 'OpenAI-compatible API';
  private readonly apiKey = process.env.OPENAI_API_KEY;
  private readonly baseUrl = process.env.OPENAI_BASE_URL ?? 'https://api.openai.com/v1';
  private readonly model = process.env.OPENAI_MODEL;
  private telemetry = { calls: 0, inputTokens: 0, outputTokens: 0, totalTokens: 0, latencyMs: 0, purposes: {} as Record<string, number> };
  lastRunMeta?: { model: string; latencyMs: number; usage?: unknown };

  getTelemetry() {
    return { ...this.telemetry, purposes: { ...this.telemetry.purposes }, lastRun: this.lastRunMeta };
  }

  consumeTelemetry() {
    const snapshot = this.getTelemetry();
    this.telemetry = { calls: 0, inputTokens: 0, outputTokens: 0, totalTokens: 0, latencyMs: 0, purposes: {} };
    return snapshot;
  }

  async run<T>(purpose: ModelPurpose, input: unknown, schema: z.ZodType<T>): Promise<T> {
    if (!this.apiKey || !this.model) throw new Error('OpenAI-compatible provider requires OPENAI_API_KEY and OPENAI_MODEL.');
    const startedAt = Date.now();
    this.lastRunMeta = undefined;
    let raw: string | null = null;
    const outputTokens = maxCompletionTokens();
    const reasoningTokens = thinkingBudget();
    for (let attempt = 0; attempt < 6; attempt += 1) {
      let response: Response;
      try {
        response = await fetch(`${this.baseUrl.replace(/\/$/, '')}/chat/completions`, {
          method: 'POST',
          headers: { authorization: `Bearer ${this.apiKey}`, 'content-type': 'application/json' },
          body: JSON.stringify({
            model: this.model,
            stream: true,
            stream_options: { include_usage: true },
            temperature: 0.2,
            messages: [{ role: 'user', content: buildPurposePrompt(purpose, input) }],
            response_format: { type: 'json_object' },
            ...(outputTokens > 0 ? { max_completion_tokens: outputTokens } : {}),
            ...(reasoningTokens > 0 ? { thinking_budget: reasoningTokens } : {}),
          }),
          signal: AbortSignal.timeout(requestTimeoutMs()),
        });
      } catch (error) {
        if (attempt === 5) throw error;
        await new Promise((resolve) => setTimeout(resolve, 4000 * (attempt + 1)));
        continue;
      }
      if (!response.ok) {
        const errorBody = await response.text();
        const retryable = [400, 429, 500, 502, 503, 504, 524].includes(response.status);
        if (!retryable || attempt === 5) throw new Error(responseErrorMessage(response.status, errorBody));
        await new Promise((resolve) => setTimeout(resolve, 4000 * (attempt + 1)));
        continue;
      }
      try {
        raw = await response.text();
      } catch (error) {
        if (attempt === 5) throw error;
        await new Promise((resolve) => setTimeout(resolve, 4000 * (attempt + 1)));
        continue;
      }
      break;
    }
    if (raw === null) throw new Error('OpenAI-compatible provider request failed.');
    let content: string;
    let usage: unknown;
    if (raw.startsWith('data:')) {
      content = raw.split(/\r?\n/).filter((line) => line.startsWith('data:') && !line.includes('[DONE]')).map((line) => {
        const chunk = JSON.parse(line.slice(5).trim()) as { choices?: Array<{ delta?: { content?: string } }>; usage?: unknown };
        if (chunk.usage) usage = chunk.usage;
        return chunk.choices?.[0]?.delta?.content ?? '';
      }).join('');
    } else {
      const envelope = z.object({ choices: z.array(z.object({ message: z.object({ content: z.string() }) })).min(1), usage: z.unknown().optional() }).parse(JSON.parse(raw));
      content = envelope.choices[0].message.content;
      usage = envelope.usage;
    }
    const meta = { model: this.model, latencyMs: Date.now() - startedAt, usage };
    this.lastRunMeta = meta;
    const tokens = extractTokenUsage(usage);
    this.telemetry.calls += 1;
    this.telemetry.inputTokens += tokens.inputTokens;
    this.telemetry.outputTokens += tokens.outputTokens;
    this.telemetry.totalTokens += tokens.totalTokens;
    this.telemetry.latencyMs += meta.latencyMs;
    this.telemetry.purposes[purpose] = (this.telemetry.purposes[purpose] ?? 0) + 1;
    let parsedContent: unknown;
    try {
      parsedContent = JSON.parse(content);
    } catch {
      throw new ModelOutputValidationError();
    }
    const output = schema.parse(parsedContent);
    return output;
  }
}
