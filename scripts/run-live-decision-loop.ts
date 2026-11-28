import 'dotenv/config';
import { existsSync, readFileSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';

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
  const options = ['ship broad demo', 'ship small verified benchmark'];
  const actualChoice = 'ship small verified benchmark';
  const config = {
    live,
    keyConfigured: Boolean(process.env.RESPONSES_API_KEY ?? process.env.ALTAPI_API_KEY),
    model: process.env.RESPONSES_MODEL ?? process.env.ALTAPI_MODEL ?? 'gpt-6.2-sol',
    provenance: 'synthetic',
  };
  if (!live) {
    process.stdout.write(`${JSON.stringify({ mode: 'dry-run', config, options, actualChoice }, null, 2)}\n`);
    return;
  }
  if (!config.keyConfigured) throw new Error('Missing RESPONSES_API_KEY or ALTAPI_API_KEY.');
  const [{ prisma }, { prepareDecision, answerDecision }, { OpenAIResponsesProvider }] = await Promise.all([
    import('../src/lib/db/prisma'),
    import('../src/lib/services/decisions'),
    import('../src/lib/llm/providers/openai-responses'),
  ]);
  const startedAt = new Date();
  const user = await prisma.user.create({ data: { email: `live-synthetic-${Date.now()}@mindmirror.invalid`, name: 'Synthetic live contract user' } });
  try {
    const evidence = await prisma.evidence.create({ data: { userId: user.id, quote: 'Synthetic evidence: the researcher repeatedly prefers evidence-backed narrow validation over broad claims.', sourceType: 'synthetic', sensitivity: 'low', kind: 'observation' } });
    const item = await prisma.cognitiveItem.create({ data: { userId: user.id, title: 'Prefers narrow verifiable validation', description: 'Synthetic item for provider contract testing.', category: 'synthetic', status: 'supported', confidence: 0.7 } });
    await prisma.cognitiveItemEvidence.create({ data: { userId: user.id, cognitiveItemId: item.id, evidenceId: evidence.id, polarity: 'support' } });
    const scenario = await prisma.decisionScenario.create({ data: { userId: user.id, title: 'Synthetic live decision loop', prompt: 'A cautious researcher has only one weekend. Should they ship a broad demo or a small verified benchmark?', options, contextTags: ['synthetic', 'provider-contract'], provenance: 'synthetic', status: 'ready' } });
    const prepare = await prepareDecision(user.id, scenario.id, { provider: new OpenAIResponsesProvider() });
    const leaksPrediction = /predictedChoice|predictedReason|confidence|predictionId/.test(JSON.stringify(prepare));
    const answer = await answerDecision(user.id, scenario.id, actualChoice, 'A narrow benchmark is the only version that can be verified within the weekend.');
    const stored = await prisma.prediction.findUniqueOrThrow({ where: { id: answer.prediction.id } });
    const report = {
      mode: 'live', startedAt: startedAt.toISOString(), config,
      success: true,
      leaksPrediction,
      scenarioId: scenario.id,
      prediction: { id: stored.id, choice: stored.choice, confidence: stored.confidence, usedItemIds: stored.usedItemIds, provenance: stored.provenance },
      expectedItemId: item.id,
      usedExpectedItem: Array.isArray(stored.usedItemIds) ? stored.usedItemIds.includes(item.id) : false,
      evaluation: { choiceCorrect: answer.evaluation.choiceCorrect, reasonScore: answer.evaluation.reasonScore, calibrationError: answer.evaluation.calibrationError },
      correctionCreated: Boolean(answer.correction),
    };
    await mkdir('evals/results', { recursive: true });
    const path = `evals/results/live-decision-loop-${startedAt.toISOString().replace(/[:.]/g, '-')}.json`;
    await writeFile(path, `${JSON.stringify(report, null, 2)}\n`);
    process.stdout.write(`${JSON.stringify({ ...report, reportPath: path }, null, 2)}\n`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
