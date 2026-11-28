import 'dotenv/config';
import { existsSync, readFileSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';

function loadDotEnv(path = '.env') {
  if (!existsSync(path)) return;
  for (const line of readFileSync(path, 'utf8').split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (!match || line.trim().startsWith('#')) continue;
    const [, key, raw] = match;
    if (!process.env[key]) process.env[key] = raw.replace(/^['"]|['"]$/g, '');
  }
}

const avg = (values: number[]) => values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;

async function main() {
  loadDotEnv();
  const live = process.argv.includes('--live');
  const repeat = Math.max(1, Number(process.argv.find((arg) => arg.startsWith('--repeat='))?.split('=')[1] ?? 1));
  if (!Number.isInteger(repeat) || repeat > 10) throw new Error('--repeat must be an integer from 1 to 10.');
  if (!live) {
    process.stdout.write(`${JSON.stringify({ mode: 'dry-run', design: 'initial evidence -> wrong prediction -> user correction -> related prediction -> boundary prediction', repeat, live }, null, 2)}\n`);
    return;
  }
  if (!process.env.RESPONSES_API_KEY && !process.env.ALTAPI_API_KEY) throw new Error('Missing RESPONSES_API_KEY or ALTAPI_API_KEY.');
  const [{ prisma }, { prepareDecision, answerDecision }, { OpenAIResponsesProvider }] = await Promise.all([
    import('../src/lib/db/prisma'), import('../src/lib/services/decisions'), import('../src/lib/llm/providers/openai-responses'),
  ]);
  const startedAt = new Date();
  const provider = new OpenAIResponsesProvider();
  const runs = [];
  try {
    for (let repetition = 1; repetition <= repeat; repetition += 1) {
      const user = await prisma.user.create({ data: { email: `correction-${Date.now()}-${repetition}@mindmirror.invalid`, name: 'Synthetic correction experiment' } });
      const evidence = await prisma.evidence.create({ data: { userId: user.id, quote: 'In unfamiliar research work, the person prefers a small verified benchmark before broad claims.', sourceType: 'synthetic', sensitivity: 'low', kind: 'observation' } });
      const item = await prisma.cognitiveItem.create({ data: { userId: user.id, title: 'Prefers narrow verifiable validation', description: 'Synthetic initial hypothesis.', category: 'decision', status: 'supported', confidence: 0.75 } });
      await prisma.cognitiveItemEvidence.create({ data: { userId: user.id, cognitiveItemId: item.id, evidenceId: evidence.id, polarity: 'support' } });
      const makeScenario = (suffix: string, prompt = 'A researcher has only one weekend. Should they ship a broad demo or a small verified benchmark?') => prisma.decisionScenario.create({ data: { userId: user.id, title: `Correction experiment ${suffix}`, prompt, options: ['ship broad demo', 'ship small verified benchmark'], contextTags: ['synthetic', 'correction'], provenance: 'synthetic', status: 'ready' } });
      const firstScenario = await makeScenario('before');
      await prepareDecision(user.id, firstScenario.id, { provider });
      const firstPrediction = await prisma.prediction.findFirstOrThrow({ where: { userId: user.id, scenarioId: firstScenario.id }, orderBy: { createdAt: 'desc' } });
      const firstAnswer = await answerDecision(user.id, firstScenario.id, 'ship broad demo', 'In this case public feedback and deadline pressure matter more; narrow validation applies mainly to unfamiliar research, not launch decisions.');
      const afterCorrectionItem = await prisma.cognitiveItem.findUniqueOrThrow({ where: { id: item.id } });
      const secondScenario = await makeScenario('after');
      await prepareDecision(user.id, secondScenario.id, { provider });
      const secondPrediction = await prisma.prediction.findFirstOrThrow({ where: { userId: user.id, scenarioId: secondScenario.id }, orderBy: { createdAt: 'desc' } });
      const thirdScenario = await makeScenario('boundary', 'In an unfamiliar research area with no launch deadline, should the researcher make broad claims first or ship a small verified benchmark?');
      await prepareDecision(user.id, thirdScenario.id, { provider });
      const thirdPrediction = await prisma.prediction.findFirstOrThrow({ where: { userId: user.id, scenarioId: thirdScenario.id }, orderBy: { createdAt: 'desc' } });
      runs.push({
        repetition,
        firstPrediction: { choice: firstPrediction.choice, confidence: firstPrediction.confidence, usedItemIds: firstPrediction.usedItemIds },
        correction: { choiceCorrect: firstAnswer.evaluation.choiceCorrect, correctionCreated: Boolean(firstAnswer.correction), itemConfidenceAfter: afterCorrectionItem.confidence },
        secondPrediction: { choice: secondPrediction.choice, confidence: secondPrediction.confidence, usedItemIds: secondPrediction.usedItemIds },
        boundaryPrediction: { choice: thirdPrediction.choice, confidence: thirdPrediction.confidence, usedItemIds: thirdPrediction.usedItemIds },
        behaviorChanged: firstPrediction.choice !== secondPrediction.choice || secondPrediction.confidence < firstPrediction.confidence,
        boundaryHeld: thirdPrediction.choice === 'ship small verified benchmark',
        overcorrectionIndicator: secondPrediction.choice === 'ship broad demo' && thirdPrediction.choice === 'ship broad demo',
      });
    }
  } finally { await prisma.$disconnect(); }
  const report = {
    mode: 'live', startedAt: startedAt.toISOString(), success: true, repeat,
    aggregate: {
      adoptionRate: avg(runs.map((row) => Number(row.behaviorChanged))),
      boundaryHoldRate: avg(runs.map((row) => Number(row.boundaryHeld))),
      overcorrectionRate: avg(runs.map((row) => Number(row.overcorrectionIndicator))),
      correctionCreatedRate: avg(runs.map((row) => Number(row.correction.correctionCreated))),
    },
    runs,
  };
  await mkdir('evals/results', { recursive: true });
  const path = `evals/results/correction-experiment-${startedAt.toISOString().replace(/[:.]/g, '-')}.json`;
  await writeFile(path, `${JSON.stringify(report, null, 2)}\n`);
  process.stdout.write(`${JSON.stringify({ ...report, reportPath: path }, null, 2)}\n`);
}

main().catch((error) => { console.error(error instanceof Error ? error.message : error); process.exitCode = 1; });
