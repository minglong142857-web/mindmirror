import { existsSync, readFileSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { z } from 'zod';
import { decisionPredictionSchema } from '../src/lib/llm/schemas';
import { OpenAIResponsesProvider } from '../src/lib/llm/providers/openai-responses';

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

async function main() {
  loadDotEnv();
  const live = process.argv.includes('--live');
  const provider = new OpenAIResponsesProvider();
  const input = {
    scenario: {
      title: 'Synthetic provider contract check',
      prompt: 'A cautious researcher has only one weekend. Should they ship a broad demo or a small verified benchmark?',
      options: ['ship broad demo', 'ship small verified benchmark'],
    },
    context: { evidence: [{ id: 'synthetic-1', summary: 'The researcher repeatedly prefers evidence-backed narrow validation over broad claims.', sensitivity: 'low' }] },
  };
  const config = {
    baseUrl: process.env.RESPONSES_BASE_URL ?? process.env.ALTAPI_BASE_URL ?? 'https://api.independent-review-api.cc/v1',
    model: process.env.RESPONSES_MODEL ?? process.env.ALTAPI_MODEL ?? 'gpt-6.2-sol',
    effort: process.env.RESPONSES_EFFORT ?? process.env.ALTAPI_EFFORT ?? 'high',
    keyConfigured: OpenAIResponsesProvider.configured(),
    live,
  };
  if (!live) {
    process.stdout.write(`${JSON.stringify({ mode: 'dry-run', config, input }, null, 2)}\n`);
    return;
  }
  if (!config.keyConfigured) throw new Error('Missing RESPONSES_API_KEY or ALTAPI_API_KEY.');
  const startedAt = new Date();
  try {
    const { output, meta } = await provider.runWithMeta('decision_prediction', input, decisionPredictionSchema);
    const choiceValid = z.string().parse(output.predictedChoice) === 'ship broad demo' || output.predictedChoice === 'ship small verified benchmark';
    const report = { mode: 'live', startedAt: startedAt.toISOString(), config, success: true, choiceValid, output, meta };
    await mkdir('evals/results', { recursive: true });
    const path = `evals/results/responses-provider-${startedAt.toISOString().replace(/[:.]/g, '-')}.json`;
    await writeFile(path, `${JSON.stringify(report, null, 2)}\n`);
    process.stdout.write(`${JSON.stringify({ ...report, reportPath: path }, null, 2)}\n`);
  } catch (error) {
    const report = { mode: 'live', startedAt: startedAt.toISOString(), config, success: false, error: error instanceof Error ? error.message : String(error) };
    await mkdir('evals/results', { recursive: true });
    const path = `evals/results/responses-provider-${startedAt.toISOString().replace(/[:.]/g, '-')}.json`;
    await writeFile(path, `${JSON.stringify(report, null, 2)}\n`);
    console.error(JSON.stringify({ ...report, reportPath: path }, null, 2));
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
