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

interface ResultRow {
  round: number;
  variant: 'legacy' | 'revised';
  engine: string;
  model: string;
  persona: string;
  scenario: string;
  expected: string;
  predictionId: string;
  choice: string;
  correct: boolean;
  confidence: number;
  usedItemIds: string[];
  usedItemTitles: string[];
  abstained: boolean;
  abstainReason: string | null;
  invalidUsedItemCount: number | null;
  invalidUsedItemIds: unknown[];
  evidenceBasisCount: number | null;
  rawConfidence: number | null;
  finalConfidence: number | null;
  reason: string;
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

function summarize(rows: ResultRow[], variant: string, engine: string, model: string) {
  const subset = rows.filter((row) => row.variant === variant && row.engine === engine);
  const answered = subset.filter((row) => !row.abstained);
  return {
    variant,
    engine,
    model,
    decisionCount: subset.length,
    rawCorrectCount: subset.filter((row) => row.correct).length,
    rawChoiceAccuracy: subset.length ? subset.filter((row) => row.correct).length / subset.length : null,
    validCitationCount: subset.filter((row) => row.usedItemIds.length > 0).length,
    validCitationRate: subset.length ? subset.filter((row) => row.usedItemIds.length > 0).length / subset.length : null,
    invalidCitationCount: subset.reduce((sum, row) => sum + (row.invalidUsedItemCount ?? 0), 0),
    answeredCount: answered.length,
    coverage: subset.length ? answered.length / subset.length : null,
    abstainedCount: subset.length - answered.length,
    abstentionRate: subset.length ? (subset.length - answered.length) / subset.length : null,
    releasedCorrectCount: answered.filter((row) => row.correct).length,
    releasedIncorrectCount: answered.filter((row) => !row.correct).length,
    releasedAccuracy: answered.length ? answered.filter((row) => row.correct).length / answered.length : null,
  };
}

async function main() {
  const fixturePath = process.env.SIM_PERSONA_FIXTURE ?? 'evals/fixtures/simulated-personas-hard.fixture.json';
  const repeats = Math.max(1, Number(process.env.CITATION_DIAGNOSIS_REPEATS ?? 3));
  const fixture = JSON.parse(readFileSync(fixturePath, 'utf8')) as { personas: FixturePersona[] };
  const [{ prisma }, { prepareDecision }] = await Promise.all([
    import('../src/lib/db/prisma'), import('../src/lib/services/decisions'),
  ]);
  const engines = [
    { key: 'qwen', label: 'Qwen3.5-35B-A3B', provider: new OpenAICompatibleProvider() },
    { key: 'sol', label: 'gpt-6.2-sol', provider: new OpenAIResponsesProvider() },
  ];
  const variants = [
    { key: 'legacy' as const, mode: 'legacy-evidence-id' as const },
    { key: 'revised' as const, mode: 'item-only' as const },
  ];
  const startedAt = new Date();
  const upstreamPersonas = [];
  const rows: ResultRow[] = [];
  try {
    for (const persona of fixture.personas) {
      const user = await prisma.user.create({ data: { email: `citation-ablation-${Date.now()}-${persona.id}@mindmirror.invalid`, name: `Citation ablation ${persona.id}` } });
      const items: Array<{ id: string; title: string; rule: string; evidenceId: string; evidenceQuote: string }> = [];
      for (const statement of persona.statements) {
        const spec = itemForRule(statement.rule);
        const evidence = await prisma.evidence.create({ data: { userId: user.id, quote: statement.text, sourceType: 'interview', sensitivity: 'low', kind: 'observation' } });
        const item = await prisma.cognitiveItem.create({ data: { userId: user.id, title: spec.title, description: spec.description, category: spec.category, scope: spec.scope, status: 'supported', confidence: 0.7 } });
        await prisma.cognitiveItemEvidence.create({ data: { userId: user.id, cognitiveItemId: item.id, evidenceId: evidence.id, polarity: 'support', note: 'Controlled citation input ablation fixture link.' } });
        items.push({ id: item.id, title: item.title, rule: statement.rule, evidenceId: evidence.id, evidenceQuote: evidence.quote });
      }
      const scenarios = [];
      for (const scenarioInput of persona.scenarios) {
        const scenario = await prisma.decisionScenario.create({ data: { userId: user.id, title: scenarioInput.title, prompt: scenarioInput.prompt, options: scenarioInput.options, contextTags: ['citation-input-ablation', persona.id], provenance: 'synthetic', status: 'ready' } });
        scenarios.push({ id: scenario.id, input: scenarioInput });
      }
      upstreamPersonas.push({ persona: persona.id, userId: user.id, items, scenarios: scenarios.map((scenario) => ({ id: scenario.id, title: scenario.input.title, expected: scenario.input.expected })) });
      for (let round = 1; round <= repeats; round += 1) {
        for (const scenario of scenarios) {
          for (const variant of variants) {
            for (const engine of engines) {
              await prepareDecision(user.id, scenario.id, { provider: engine.provider, decisionContextInputMode: variant.mode });
              const prediction = await prisma.prediction.findFirstOrThrow({ where: { userId: user.id, scenarioId: scenario.id }, orderBy: { createdAt: 'desc' } });
              const modelRun = await prisma.modelRun.findFirst({ where: { userId: user.id, purpose: 'decision_prediction' }, orderBy: { createdAt: 'desc' } });
              const meta = modelRun?.resultMeta && typeof modelRun.resultMeta === 'object' && !Array.isArray(modelRun.resultMeta) ? modelRun.resultMeta as Record<string, unknown> : {};
              const usedItemIds = Array.isArray(prediction.usedItemIds) ? prediction.usedItemIds.filter((item): item is string => typeof item === 'string') : [];
              rows.push({
                round,
                variant: variant.key,
                engine: engine.key,
                model: engine.label,
                persona: persona.id,
                scenario: scenario.input.title,
                expected: scenario.input.expected,
                predictionId: prediction.id,
                choice: prediction.choice,
                correct: prediction.choice === scenario.input.expected,
                confidence: prediction.confidence,
                usedItemIds,
                usedItemTitles: usedItemIds.map((itemId) => items.find((item) => item.id === itemId)?.title ?? itemId),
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
          }
        }
      }
    }
  } finally {
    await prisma.$disconnect();
  }
  const summaries = variants.flatMap((variant) => engines.map((engine) => summarize(rows, variant.key, engine.key, engine.label)));
  const newlyReleased = rows.filter((revised) => {
    if (revised.variant !== 'revised' || revised.abstained) return false;
    const legacy = rows.find((row) => row.variant === 'legacy' && row.round === revised.round && row.engine === revised.engine && row.persona === revised.persona && row.scenario === revised.scenario);
    return legacy?.abstained === true;
  }).map((row) => ({
    round: row.round,
    engine: row.engine,
    persona: row.persona,
    scenario: row.scenario,
    expected: row.expected,
    choice: row.choice,
    correct: row.correct,
    confidence: row.confidence,
    usedItemTitles: row.usedItemTitles,
    reason: row.reason,
  }));
  const report = {
    mode: 'prediction-citation-input-ablation',
    startedAt: startedAt.toISOString(),
    fixture: fixturePath,
    repeats,
    note: 'One fixed manually constructed upstream state is reused for every round, variant, and provider. Only the decision_prediction evidence serialization changes: legacy includes generic evidence id; revised removes it while retaining itemId. Validation and abstention rules are unchanged.',
    variants,
    upstreamPersonas,
    summaries,
    newlyReleasedCount: newlyReleased.length,
    newlyReleased,
    rows,
  };
  await mkdir('evals/results', { recursive: true });
  const path = `evals/results/prediction-citation-input-ablation-${startedAt.toISOString().replace(/[:.]/g, '-')}.json`;
  await writeFile(path, `${JSON.stringify(report, null, 2)}\n`);
  process.stdout.write(`${JSON.stringify({ ...report, reportPath: path }, null, 2)}\n`);
}

main().catch((error) => { console.error(error instanceof Error ? error.message : error); process.exitCode = 1; });
