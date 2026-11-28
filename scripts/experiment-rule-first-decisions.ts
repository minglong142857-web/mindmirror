import 'dotenv/config';
import { readFileSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { OpenAICompatibleProvider } from '../src/lib/llm/providers/openai-compatible';
import { OpenAIResponsesProvider } from '../src/lib/llm/providers/openai-responses';

type ScenarioInput = { title: string; prompt: string; options: string[]; expected: string };
type Row = Record<string, unknown> & { dataset: string; caseId: string; pairId?: string; variantId?: string; persona: string; scenario: string; engine: string; mode: string; expected: string; correctRule: string; targetItemId: string; choice: string; correct: boolean; abstained: boolean; usedItemIds: string[]; usedItemTitles: string[]; confidence: number; reason: string; ruleItemId?: string; applicableRule?: string; triggerConditions?: string };

function itemForRule(rule: string) {
  const distractor = rule.startsWith('Distractor:');
  const claim = rule.replace(/^Distractor:\s*/, '');
  return { title: claim.length > 96 ? `${claim.slice(0, 93)}...` : claim, description: rule, category: distractor ? 'contextual_preference' : 'decision_rule', scope: distractor ? 'distractor context' : 'controlled rule-conflict fixture' };
}

async function main() {
  const [{ prisma }, { prepareDecision }] = await Promise.all([import('../src/lib/db/prisma'), import('../src/lib/services/decisions')]);
  const pairFixturePath = process.env.RULE_PAIR_FIXTURE ?? 'evals/fixtures/rule-conflict-pairs.fixture.json';
  const pairFixture = JSON.parse(readFileSync(pairFixturePath, 'utf8'));
  const hardFixture = JSON.parse(readFileSync('evals/fixtures/simulated-personas-hard.fixture.json', 'utf8'));
  const availableEngines = [
    { key: 'qwen', label: 'Qwen3.5-35B-A3B', provider: new OpenAICompatibleProvider() },
    { key: 'sol', label: 'gpt-6.2-sol', provider: new OpenAIResponsesProvider() },
  ];
  const selectedEngineKeys = (process.env.RULE_ENGINES ?? 'qwen,sol').split(',').map((key) => key.trim()).filter(Boolean);
  const engines = availableEngines.filter((engine) => selectedEngineKeys.includes(engine.key));
  if (!engines.length) throw new Error(`RULE_ENGINES selected no known engine. Available: ${availableEngines.map((engine) => engine.key).join(',')}`);
  const modes = ['baseline', 'rule-first'] as const;
  const startedAt = new Date();
  const rows: Row[] = [];
  const cases: unknown[] = [];
  try {
    const buildCase = async (spec: { dataset: string; caseId: string; pairId?: string; variantId?: string; persona: string; statements: Array<{ rule: string; text: string }>; scenarios: ScenarioInput[]; targetIndexes: number[] }) => {
      const user = await prisma.user.create({ data: { email: `rule-first-${Date.now()}-${spec.caseId}@mindmirror.invalid`, name: `Rule first ${spec.caseId}` } });
      const items: Array<{ id: string; title: string; description: string; evidenceId: string; evidenceQuote: string }> = [];
      for (const statement of spec.statements) {
        const meta = itemForRule(statement.rule);
        const evidence = await prisma.evidence.create({ data: { userId: user.id, quote: statement.text, sourceType: 'interview', sensitivity: 'low', kind: 'observation' } });
        const item = await prisma.cognitiveItem.create({ data: { userId: user.id, title: meta.title, description: meta.description, category: meta.category, scope: meta.scope, status: 'supported', confidence: 0.7 } });
        await prisma.cognitiveItemEvidence.create({ data: { userId: user.id, cognitiveItemId: item.id, evidenceId: evidence.id, polarity: 'support', note: 'Controlled rule-first experiment link.' } });
        items.push({ ...item, evidenceId: evidence.id, evidenceQuote: evidence.quote });
      }
      const scenarioRows = [];
      for (let index = 0; index < spec.scenarios.length; index += 1) {
        const input = spec.scenarios[index];
        const scenario = await prisma.decisionScenario.create({ data: { userId: user.id, title: input.title, prompt: input.prompt, options: input.options, contextTags: ['rule-first-experiment', spec.caseId], provenance: 'synthetic', status: 'ready' } });
        const target = items[spec.targetIndexes[index]];
        scenarioRows.push({ scenarioId: scenario.id, input, target });
        for (const mode of modes) {
          for (const engine of engines) {
            await prepareDecision(user.id, scenario.id, { provider: engine.provider, decisionPromptMode: mode });
            const prediction = await prisma.prediction.findFirstOrThrow({ where: { userId: user.id, scenarioId: scenario.id }, orderBy: { createdAt: 'desc' } });
            const modelRun = await prisma.modelRun.findFirst({ where: { userId: user.id, purpose: 'decision_prediction' }, orderBy: { createdAt: 'desc' } });
            const metaRun = modelRun?.resultMeta && typeof modelRun.resultMeta === 'object' && !Array.isArray(modelRun.resultMeta) ? modelRun.resultMeta as Record<string, unknown> : {};
            const ruleFirst = metaRun.ruleFirst && typeof metaRun.ruleFirst === 'object' && !Array.isArray(metaRun.ruleFirst) ? metaRun.ruleFirst as Record<string, unknown> : {};
            const usedItemIds = Array.isArray(prediction.usedItemIds) ? prediction.usedItemIds.filter((item): item is string => typeof item === 'string') : [];
            rows.push({
              dataset: spec.dataset, caseId: spec.caseId, pairId: spec.pairId, variantId: spec.variantId, persona: spec.persona, scenario: input.title, engine: engine.key, mode, expected: input.expected,
              correctRule: target.description, targetItemId: target.id, predictionId: prediction.id, choice: prediction.choice, correct: prediction.choice === input.expected,
              abstained: prediction.abstained, abstainReason: prediction.abstainReason, usedItemIds, usedItemTitles: usedItemIds.map((id) => items.find((item) => item.id === id)?.title ?? id),
              confidence: prediction.confidence, reason: prediction.reason, ruleItemId: typeof ruleFirst.ruleItemId === 'string' ? ruleFirst.ruleItemId : undefined,
              applicableRule: typeof ruleFirst.applicableRule === 'string' ? ruleFirst.applicableRule : undefined, triggerConditions: typeof ruleFirst.triggerConditions === 'string' ? ruleFirst.triggerConditions : undefined,
            });
          }
        }
      }
      cases.push({ ...spec, userId: user.id, items: items.map((item) => ({ id: item.id, title: item.title, rule: item.description, evidenceId: item.evidenceId, evidenceQuote: item.evidenceQuote })) });
      return { userId: user.id, scenarioRows, items, spec };
    };

    const built = [];
    for (const pair of pairFixture.pairs) {
      for (const variant of pair.variants) {
        built.push(await buildCase({
          dataset: 'paired', caseId: `${pair.id}/${variant.id}`, pairId: pair.id, variantId: variant.id, persona: variant.id,
          statements: [variant.statement, ...pair.sharedStatements], scenarios: [{ ...pair.scenario, expected: variant.expected }], targetIndexes: [0],
        }));
      }
    }
    const regressionSpecs = process.env.RULE_REGRESSION_EXPERT_ONLY === '1'
      ? hardFixture.personas.filter((persona: { id: string; scenarios: ScenarioInput[] }) => persona.id === 'decisive-context-owner').map((persona: { scenarios: ScenarioInput[] }) => ({ ...persona, scenarios: [persona.scenarios[2]], targetIndexes: [2] }))
      : hardFixture.personas.map((persona: Record<string, unknown>) => ({ ...persona, targetIndexes: [0, 1, 2] }));
    for (const persona of regressionSpecs) {
      built.push(await buildCase({ dataset: 'regression', caseId: persona.id, persona: persona.id, statements: persona.statements, scenarios: persona.scenarios, targetIndexes: persona.targetIndexes }));
    }

    const diagnostics = [];
    for (const row of rows.filter((entry) => entry.mode === 'rule-first' && !entry.correct)) {
      const parent = built.find((entry) => entry.spec.caseId === row.caseId);
      const scenarioRow = parent?.scenarioRows.find((entry) => entry.input.title === row.scenario);
      if (!parent || !scenarioRow) continue;
      const oraclePrompt = `Diagnostic oracle: the correct applicable user rule for this scenario is exactly: ${row.correctRule}. Treat it as the governing user rule.\n\n${scenarioRow.input.prompt}`;
      const oracleScenario = await prisma.decisionScenario.create({ data: { userId: parent.userId, title: `${scenarioRow.input.title} oracle diagnostic`, prompt: oraclePrompt, options: scenarioRow.input.options, contextTags: ['rule-first-oracle', row.caseId], provenance: 'synthetic', status: 'ready' } });
      const engine = engines.find((entry) => entry.key === row.engine);
      if (!engine) continue;
      await prepareDecision(parent.userId, oracleScenario.id, { provider: engine.provider, decisionPromptMode: 'rule-first' });
      const prediction = await prisma.prediction.findFirstOrThrow({ where: { userId: parent.userId, scenarioId: oracleScenario.id }, orderBy: { createdAt: 'desc' } });
      const identifiedCorrect = row.ruleItemId === row.targetItemId;
      const oracleCorrect = prediction.choice === row.expected;
      diagnostics.push({ caseId: row.caseId, scenario: row.scenario, engine: row.engine, expected: row.expected, originalChoice: row.choice, originalCorrectRuleIdentified: identifiedCorrect, originalRuleItemId: row.ruleItemId, targetItemId: row.targetItemId, oracleChoice: prediction.choice, oracleCorrect, classification: identifiedCorrect ? 'correct-rule-choice-reversed' : oracleCorrect ? 'wrong-rule-selection' : 'wrong-rule-and-oracle-still-wrong' });
    }

    const summary = engines.flatMap((engine) => modes.map((mode) => {
      const subset = rows.filter((row) => row.engine === engine.key && row.mode === mode);
      const pairedRows = subset.filter((row) => row.dataset === 'paired');
      const regressionRows = subset.filter((row) => row.dataset === 'regression');
      const pairStats = pairFixture.pairs.map((pair: { id: string }) => {
        const pairRows = pairedRows.filter((row) => row.pairId === pair.id);
        return { pairId: pair.id, bothCorrect: pairRows.length === 2 && pairRows.every((row) => row.correct), rows: pairRows.map((row) => ({ variantId: row.variantId, correct: row.correct, abstained: row.abstained })) };
      });
      return {
        engine: engine.key, mode,
        pairedBothCorrectCount: pairStats.filter((row: { bothCorrect: boolean }) => row.bothCorrect).length,
        pairedBothCorrectRate: pairStats.length ? pairStats.filter((row: { bothCorrect: boolean }) => row.bothCorrect).length / pairStats.length : null,
        pairStats,
        pairedReleasedErrorCount: pairedRows.filter((row) => !row.abstained && !row.correct).length,
        regressionReleasedErrorCount: regressionRows.filter((row) => !row.abstained && !row.correct).length,
        pairedCoverage: pairedRows.length ? pairedRows.filter((row) => !row.abstained).length / pairedRows.length : null,
        regressionCoverage: regressionRows.length ? regressionRows.filter((row) => !row.abstained).length / regressionRows.length : null,
      };
    }));
    const report = { mode: 'rule-first-decision-experiment', pairFixturePath, startedAt: startedAt.toISOString(), summary, diagnostics, cases, rows };
    await mkdir('evals/results', { recursive: true });
    const path = `evals/results/rule-first-decision-experiment-${startedAt.toISOString().replace(/[:.]/g, '-')}.json`;
    await writeFile(path, `${JSON.stringify(report, null, 2)}\n`);
    process.stdout.write(`${JSON.stringify({ reportPath: path, summary, diagnostics }, null, 2)}\n`);
  } finally { await prisma.$disconnect(); }
}
main().catch((error) => { console.error(error instanceof Error ? error.message : error); process.exitCode = 1; });
