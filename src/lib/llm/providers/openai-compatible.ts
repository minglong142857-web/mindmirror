import { z } from 'zod';
import { buildPurposePrompt } from '../prompts';
import type { ModelProvider, ModelPurpose } from '../types';

export class OpenAICompatibleProvider implements ModelProvider {
  readonly label = 'OpenAI-compatible API';
  private readonly apiKey = process.env.OPENAI_API_KEY;
  private readonly baseUrl = process.env.OPENAI_BASE_URL ?? 'https://api.openai.com/v1';
  private readonly model = process.env.OPENAI_MODEL;

  async run<T>(purpose: ModelPurpose, input: unknown, schema: z.ZodType<T>): Promise<T> {
    if (!this.apiKey || !this.model) throw new Error('OpenAI-compatible provider requires OPENAI_API_KEY and OPENAI_MODEL.');
    const response = await fetch(`${this.baseUrl.replace(/\/$/, '')}/chat/completions`, {
      method: 'POST',
      headers: { authorization: `Bearer ${this.apiKey}`, 'content-type': 'application/json' },
      body: JSON.stringify({ model: this.model, stream: true, temperature: 0.2, messages: [{ role: 'user', content: buildPurposePrompt(purpose, input) }], response_format: { type: 'json_object' } }),
    });
    if (!response.ok) throw new Error(`OpenAI-compatible provider returned HTTP ${response.status}.`);
    const raw = await response.text();
    let content: string;
    if (raw.startsWith('data:')) {
      content = raw.split(/\r?\n/).filter((line) => line.startsWith('data:') && !line.includes('[DONE]')).map((line) => {
        const chunk = JSON.parse(line.slice(5).trim()) as { choices?: Array<{ delta?: { content?: string } }> };
        return chunk.choices?.[0]?.delta?.content ?? '';
      }).join('');
    } else {
      content = z.object({ choices: z.array(z.object({ message: z.object({ content: z.string() }) })).min(1) }).parse(JSON.parse(raw)).choices[0].message.content;
    }
    return schema.parse(JSON.parse(content));
  }
}
