import { z } from 'zod';
import { extractTokenUsage } from '../../../../core/cost';
import { buildPurposePrompt } from '../prompts';
import type { ModelProvider, ModelPurpose } from '../types';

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
    let response: Response | null = null;
    for (let attempt = 0; attempt < 6; attempt += 1) {
      try {
        response = await fetch(`${this.baseUrl.replace(/\/$/, '')}/chat/completions`, {
          method: 'POST',
          headers: { authorization: `Bearer ${this.apiKey}`, 'content-type': 'application/json' },
          body: JSON.stringify({ model: this.model, stream: true, stream_options: { include_usage: true }, temperature: 0.2, messages: [{ role: 'user', content: buildPurposePrompt(purpose, input) }], response_format: { type: 'json_object' } }),
          signal: AbortSignal.timeout(45000),
        });
      } catch (error) {
        if (attempt === 5) throw error;
        await new Promise((resolve) => setTimeout(resolve, 4000 * (attempt + 1)));
        continue;
      }
      if (response.ok) break;
      if (![429, 500, 502, 503, 504, 524].includes(response.status) || attempt === 5) throw new Error(`OpenAI-compatible provider returned HTTP ${response.status}.`);
      await new Promise((resolve) => setTimeout(resolve, 4000 * (attempt + 1)));
    }
    if (!response || !response.ok) throw new Error('OpenAI-compatible provider request failed.');
    const raw = await response.text();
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
    const output = schema.parse(JSON.parse(content));
    const meta = { model: this.model, latencyMs: Date.now() - startedAt, usage };
    this.lastRunMeta = meta;
    const tokens = extractTokenUsage(usage);
    this.telemetry.calls += 1;
    this.telemetry.inputTokens += tokens.inputTokens;
    this.telemetry.outputTokens += tokens.outputTokens;
    this.telemetry.totalTokens += tokens.totalTokens;
    this.telemetry.latencyMs += meta.latencyMs;
    this.telemetry.purposes[purpose] = (this.telemetry.purposes[purpose] ?? 0) + 1;
    return output;
  }
}
