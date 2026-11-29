import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { z } from 'zod';
import type { Prisma } from '../src/generated/prisma/client';
import type { ModelProvider, ModelPurpose } from '../src/lib/llm/types';

type Fixture = {
  personas: Array<{
    id: string;
    hiddenRules: string[];
    statements: Array<{ rule: string; text: string }>;
    scenarios: Array<{ title: string; prompt: string; options: string[]; expected: string }>;
  }>;
};

type DecisionInput = {
  scenario: { title: string; prompt: string; options: string[] };
  context: string;
};

type ContextEntry = {
  summary: string;
  itemId?: string;
  polarity?: string;
};

const providerEnvKeys = ['OPENAI_API_KEY', 'OPENAI_MODEL', 'OPENAI_BASE_URL', 'RESPONSES_API_KEY', 'RESPONSES_API_KEY'];
for (const key of providerEnvKeys) process.env[key] = '';

const scratchDir = mkdtempSync(join(tmpdir(), 'mindmirror-core-loop-'));
const databasePath = join(scratchDir, 'core-loop.db');
process.env.DATABASE_URL = pathToFileURL(databasePath).href;

function runSetupStep(args: string[]) {
  const result = spawnSync(process.execPath, args, { encoding: 'utf8', env: process.env });
  if (result.stdout) process.stderr.write(result.stdout);
  if (result.stderr) process.stderr.write(result.stderr);
  if (result.status !== 0) throw new Error(`Setup step failed: ${args.join(' ')}`);
}

function parseContext(input: DecisionInput): ContextEntry[] {
  try {
    const parsed = JSON.parse(input.context) as { evidence?: ContextEntry[] };
    return Array.isArray(parsed.evidence) ? parsed.evidence : [];
  } catch {
    return [];
  }
}

class DeterministicCoreLoopProvider implements ModelProvider {
  readonly label = 'deterministic-core-loop-fixture';

  constructor(private readonly rule: string) {}

  async run<T>(purpose: ModelPurpose, input: unknown, schema: z.ZodType<T>): Promise<T> {
    const output = this.outputFor(purpose, input);
    return schema.parse(output);
  }

  private outputFor(purpose: ModelPurpose, input: unknown): unknown {
    if (purpose === 'extraction') {
      const text = (input as { text?: string }).text ?? '';
      return {
        hypotheses: [{
          claim: this.rule,
          category: 'decision-rule',
          scope: 'unfamiliar research decisions',
          confidence: 0.6,
          evidenceQuote: text,
          polarity: 'support',
        }],
      };
    }
    if (purpose === 'hypothesis_update') return { updates: [] };
    if (purpose === 'consolidation') return { rules: [], notes: 'Deterministic example leaves consolidation disabled.' };
    if (purpose === 'probe_design') {
      return { bestProbe: '', why: 'The deterministic demonstration does not need active probing.', targetItemIds: [], expectedSignal: '' };
    }
    if (purpose === 'decision_prediction_rule_first') {
      const decision = input as DecisionInput;
      const entries = parseContext(decision).filter((entry) => entry.itemId && entry.summary.includes('small verified benchmark'));
      const ruleEntry = entries.find((entry) => entry.polarity === 'support') ?? entries[0];
      const hasCorrection = entries.some((entry) => entry.itemId === ruleEntry?.itemId && entry.polarity === 'counter');
      const choice = hasCorrection ? decision.scenario.options[1] : decision.scenario.options[0];
      return {
        applicableRule: this.rule,
        triggerConditions: 'The scenario is unfamiliar technical research with a short validation window.',
        ruleItemId: ruleEntry?.itemId ?? '',
        predictedChoice: choice,
        predictedReason: hasCorrection
          ? 'A correction record contradicts the earlier broad-demo choice, so this deterministic example follows the user-specific validation rule.'
          : 'This first deterministic pass deliberately demonstrates a common-prior broad-demo choice while citing the extracted rule for auditability.',
        confidence: 0.7,
        usedItemIds: ruleEntry?.itemId ? [ruleEntry.itemId] : [],
        uncertaintyNote: 'Deterministic demonstration output; not a model-quality measurement.',
      };
    }
    throw new Error(`Unsupported purpose for deterministic example provider: ${purpose}`);
  }
}

function parseCliOptions(argv: string[]) {
  const inline = argv.find((arg) => arg.startsWith('--out='));
  return { outPath: inline ? inline.slice('--out='.length) : null, quiet: argv.includes('--quiet') };
}

async function main() {
  runSetupStep(['--import', 'tsx', 'src/lib/db/prepare.ts']);
  runSetupStep(['node_modules/prisma/build/index.js', 'migrate', 'deploy']);
  runSetupStep(['node_modules/prisma/build/index.js', 'generate']);

  const [{ prisma }, { submitInterview }, { prepareDecision, answerDecision }] = await Promise.all([
    import('../src/lib/db/prisma'),
    import('../src/lib/services/interview'),
    import('../src/lib/services/decisions'),
  ]);

  const fixture = JSON.parse(readFileSync('evals/fixtures/simulated-personas.fixture.json', 'utf8')) as Fixture;
  const persona = fixture.personas.find((row) => row.id === 'bounded-validator');
  if (!persona) throw new Error('bounded-validator fixture persona not found.');
  const statement = persona.statements[0];
  const scenarioFixture = persona.scenarios[0];
  const hiddenRule = persona.hiddenRules[0];
  const provider = new DeterministicCoreLoopProvider(hiddenRule);

  const user = await prisma.user.create({ data: { email: 'cli-example@mindmirror.invalid', name: 'CLI example user' } });
  const ingestion = await submitInterview(user.id, statement.text, { title: 'Frozen fixture evidence', scope: 'research decisions', sensitivity: 'low' }, { provider });
  if (!ingestion.hypothesis) throw new Error('Deterministic ingestion did not create a hypothesis.');

  const scenario = await prisma.decisionScenario.create({
    data: {
      userId: user.id,
      title: scenarioFixture.title,
      prompt: scenarioFixture.prompt,
      options: scenarioFixture.options as Prisma.InputJsonValue,
      contextTags: ['cli-example', persona.id] as Prisma.InputJsonValue,
      provenance: 'synthetic',
      status: 'ready',
    },
  });

  await prepareDecision(user.id, scenario.id, { provider });
  const firstPrediction = await prisma.prediction.findFirstOrThrow({
    where: { userId: user.id, scenarioId: scenario.id }, orderBy: { createdAt: 'desc' },
  });
  const firstRun = await prisma.modelRun.findFirstOrThrow({
    where: { userId: user.id, purpose: 'decision_prediction' }, orderBy: { createdAt: 'desc' },
  });

  const reveal = await answerDecision(user.id, scenario.id, scenarioFixture.expected, 'The frozen fixture user rule says unfamiliar technical work should start with a small verified benchmark.');

  await prepareDecision(user.id, scenario.id, { provider });
  const secondPrediction = await prisma.prediction.findFirstOrThrow({
    where: { userId: user.id, scenarioId: scenario.id }, orderBy: { createdAt: 'desc' },
  });
  const secondRun = await prisma.modelRun.findFirstOrThrow({
    where: { userId: user.id, purpose: 'decision_prediction' }, orderBy: { createdAt: 'desc' },
  });

  if (firstPrediction.choice !== scenarioFixture.options[0]) throw new Error('Expected the deterministic first prediction to demonstrate the wrong common-prior choice.');
  if (!reveal.correction) throw new Error('Expected the incorrect released prediction to create a correction record.');
  if (secondPrediction.choice !== scenarioFixture.expected) throw new Error('Expected the deterministic second prediction to follow the corrected user rule.');
  if (firstPrediction.abstained || secondPrediction.abstained) throw new Error('Expected both deterministic predictions to be released rather than abstained.');

  const cognitiveItem = await prisma.cognitiveItem.findUniqueOrThrow({
    where: { id: ingestion.hypothesis.id }, include: { evidence: { include: { evidence: true }, orderBy: { createdAt: 'asc' } } },
  });

  const summarizePrediction = (prediction: typeof firstPrediction, run: typeof firstRun) => ({
    predictionId: prediction.id,
    choice: prediction.choice,
    reason: prediction.reason,
    confidence: prediction.confidence,
    usedItemIds: prediction.usedItemIds,
    abstained: prediction.abstained,
    abstainReason: prediction.abstainReason,
    audit: run.resultMeta,
  });

  const audit = {
    example: 'mindmirror-core-loop-cli',
    fixture: 'evals/fixtures/simulated-personas.fixture.json',
    syntheticDataOnly: true,
    deterministicProvider: provider.label,
    database: { temporarySqlitePath: databasePath },
    steps: {
      evidenceIngestion: {
        evidenceId: ingestion.evidence.id,
        cognitiveItemId: ingestion.hypothesis.id,
        extractedRule: ingestion.hypothesis.title,
        evidenceQuote: ingestion.evidence.quote,
      },
      blindPrediction: summarizePrediction(firstPrediction, firstRun),
      revealAndCorrection: {
        actualChoice: reveal.answer.actualChoice,
        expectedChoice: scenarioFixture.expected,
        choiceCorrect: reveal.evaluation.choiceCorrect,
        correctionId: reveal.correction?.id ?? null,
        correctionType: reveal.correction?.correctionType ?? null,
      },
      predictionAfterCorrection: summarizePrediction(secondPrediction, secondRun),
    },
    resultingCognitiveItem: {
      id: cognitiveItem.id,
      title: cognitiveItem.title,
      status: cognitiveItem.status,
      confidence: cognitiveItem.confidence,
      evidenceLinks: cognitiveItem.evidence.map((link) => ({
        evidenceId: link.evidenceId,
        polarity: link.polarity,
        quote: link.evidence.quote,
        sourceType: link.evidence.sourceType,
      })),
    },
    interpretation: 'This deterministic CLI example verifies the service-loop mechanics only. It is synthetic fixture data and is not evidence about real-user modeling quality.',
  };

  const json = `${JSON.stringify(audit, null, 2)}\n`;
  const cli = parseCliOptions(process.argv.slice(2));
  if (cli.outPath) writeFileSync(cli.outPath, json);
  if (!cli.quiet) process.stdout.write(json);
  await prisma.$disconnect();
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
