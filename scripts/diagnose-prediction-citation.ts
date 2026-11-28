import 'dotenv/config';
import { readFileSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { OpenAICompatibleProvider } from '../src/lib/llm/providers/openai-compatible';
import { OpenAIResponsesProvider } from '../src/lib/llm/providers/openai-responses';

interface FixturePersona {
  id: string;
  hiddenRules: string[];
  scenarios: Array<{ title: string; prompt: string; options: string[]; expected: string }>;
  statements: Array<{ rule: string; text: string }>;
}

function itemForRule(rule: string) {
  const distractor = rule.startsWith('Distractor:');
  const claim = rule.replace(/^Distractor:\s*/, '');
  return {
    title: claim.length > 96 ? `${claim.slice(0, 93)}...` : claim,
    description: rule,
    category: distractor ? 'contextual_preference' : 'decision_rule',
    scope: distractor ? 'distractor context' : 'controlled hard-persona fixture',
  };
}

async function main() {
  const fixturePath = process.env.SIM_PERSONA_FIXTURE ?? 'evals/fixtures/simulated-personas-hard.fixture.json';
  const fixture = JSON.parse(readFileSync(fixturePath, 'utf8')) as { personas: FixturePersona[] };
  const [{ prisma }, { prepareDecision }] = await Promise.all([
    import('../src/lib/db/prisma'), import('../src/lib/services/decisions'),
  ]);
  const engines = [
    { key: 'qwen', label: 'Qwen3.5-35B-A3B', provider: new OpenAICompatibleProvider() },
    { key: 'sol', label: 'gpt-6.2-sol', provider: new OpenAIResponsesProvider() },
  ];
  const startedAt = new Date();
  const personaRows = [];
  try {
    for (const persona of fixture.personas) {
      const user = await prisma.user.create({ data: { email: `citation-diagnosis-${Date.now()}-${persona.id}@mindmirror.invalid`, name: `Citation diagnosis ${persona.id}` } });
      const items: Array<{ id: string; title: string; rule: string; evidenceId: string }> = [];
      for (const statement of persona.statements) {
        const spec = itemForRule(statement.rule);
        const evidence = await prisma.evidence.create({ data: { userId: user.id, quote: statement.text, sourceType: 'interview', sensitivity: 'low', kind: 'observation' } });
        const item = await prisma.cognitiveItem.create({ data: { userId: user.id, title: spec.title, description: spec.description, category: spec.category, scope: spec.scope, status: 'supported', confidence: 0.7 } });
        await prisma.cognitiveItemEvidence.create({ data: { userId: user.id, cognitiveItemId: item.id, evidenceId: evidence.id, polarity: 'support', note: 'Controlled diagnosis fixture link.' } });
        items.push({ id: item.id, title: item.title, rule: statement.rule, evidenceId: evidence.id });
      }
      const scenarios = [];
      for (const scenarioInput of persona.scenarios) {
        const scenario = await prisma.decisionScenario.create({ data: { userId: user.id, title: scenarioInput.title, prompt: scenarioInput.prompt, options: scenarioInput.options, contextTags: ['citation-diagnosis', persona.id], provenance: 'synthetic', status: 'ready' } });
        const predictions = [];
        for (const engine of engines) {
          await prepareDecision(user.id, scenario.id, { provider: engine.provider });
          const prediction = await prisma.prediction.findFirstOrThrow({ where: { userId: user.id, scenarioId: scenario.id }, orderBy: { createdAt: 'desc' } });
          const modelRun = await prisma.modelRun.findFirst({ where: { userId: user.id, purpose: 'decision_prediction' }, orderBy: { createdAt: 'desc' } });
          const meta = modelRun?.resultMeta && typeof modelRun.resultMeta === 'object' && !Array.isArray(modelRun.resultMeta) ? modelRun.resultMeta as Record<string, unknown> : {};
          const usedItemIds = Array.isArray(prediction.usedItemIds) ? prediction.usedItemIds.filter((item): item is string => typeof item === 'string') : [];
          predictions.push({
            engine: engine.key,
            model: engine.label,
            predictionId: prediction.id,
            choice: prediction.choice,
            correct: prediction.choice === scenarioInput.expected,
            confidence: prediction.confidence,
            usedItemIds,
            usedItemTitles: usedItemIds.map((id) => items.find((item) => item.id === id)?.title ?? id),
            abstained: prediction.abstained,
            abstainReason: prediction.abstainReason,
            invalidUsedItemCount: typeof meta.invalidUsedItemCount === 'number' ? meta.invalidUsedItemCount : null,
            invalidUsedItemIds: Array.isArray(meta.invalidUsedItemIds) ? meta.invalidUsedItemIds : [],
            evidenceBasisCount: typeof meta.evidenceBasisCount === 'number' ? meta.evidenceBasisCount : null,
            rawConfidence: typeof meta.rawConfidence === 'number' ? meta.rawConfidence : null,
            finalConfidence: typeof meta.finalConfidence === 'number' ? meta.finalConfidence : null,
            reason: prediction.reason,
          });
        }
        scenarios.push({ title: scenarioInput.title, prompt: scenarioInput.prompt, options: scenarioInput.options, expected: scenarioInput.expected, predictions });
      }
      personaRows.push({ persona: persona.id, userId: user.id, items, scenarios });
    }
  } finally {
    await prisma.$disconnect();
  }
  const allPredictions = personaRows.flatMap((persona) => persona.scenarios.flatMap((scenario) => scenario.predictions.map((prediction) => ({ persona: persona.persona, scenario: scenario.title, expected: scenario.expected, ...prediction }))));
  const engineSummaries = engines.map((engine) => {
    const rows = allPredictions.filter((row) => row.engine === engine.key);
    const answered = rows.filter((row) => !row.abstained);
    return {
      engine: engine.key,
      model: engine.label,
      decisionCount: rows.length,
      preAbstentionCorrectCount: rows.filter((row) => row.correct).length,
      preAbstentionChoiceAccuracy: rows.length ? rows.filter((row) => row.correct).length / rows.length : null,
      answeredCount: answered.length,
      coverage: rows.length ? answered.length / rows.length : null,
      abstentionRate: rows.length ? (rows.length - answered.length) / rows.length : null,
      citationRate: rows.length ? rows.filter((row) => row.usedItemIds.length > 0).length / rows.length : null,
      answeredCitationRate: answered.length ? answered.filter((row) => row.usedItemIds.length > 0).length / answered.length : null,
      zeroCitationCount: rows.filter((row) => row.usedItemIds.length === 0).length,
      reasons: rows.reduce<Record<string, number>>((acc, row) => {
        const key = row.abstainReason || 'answered';
        acc[key] = (acc[key] ?? 0) + 1;
        return acc;
      }, {}),
    };
  });
  const report = {
    mode: 'controlled-prediction-citation-diagnosis',
    startedAt: startedAt.toISOString(),
    fixture: fixturePath,
    note: 'Cognitive items, evidence links, scenarios, and database state are fixed manually; only the prediction provider changes. No extraction or hypothesis-update model call is involved.',
    engineSummaries,
    personas: personaRows,
  };
  await mkdir('evals/results', { recursive: true });
  const path = `evals/results/prediction-citation-diagnosis-${startedAt.toISOString().replace(/[:.]/g, '-')}.json`;
  await writeFile(path, `${JSON.stringify(report, null, 2)}\n`);
  process.stdout.write(`${JSON.stringify({ ...report, reportPath: path }, null, 2)}\n`);
}

main().catch((error) => { console.error(error instanceof Error ? error.message : error); process.exitCode = 1; });
