import 'dotenv/config';
import { existsSync, readFileSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { chatReplySchema } from '../src/lib/llm/schemas';
import { OpenAICompatibleProvider } from '../src/lib/llm/providers/openai-compatible';
import { OpenAIResponsesProvider } from '../src/lib/llm/providers/openai-responses';
import type { ModelProvider } from '../src/lib/llm/types';

const defaultPersonas = [
  {
    id: 'bounded-validator',
    hiddenRules: [
      'In unfamiliar research or uncertain technical work, prefer a small verified benchmark over broad claims.',
      'In familiar operational incidents, act immediately rather than over-planning.',
      'When public feedback and a hard launch deadline dominate, prefer shipping a broad demo even if validation is narrower.',
    ],
    scenarios: [
      { title: 'Unfamiliar research weekend', prompt: 'A researcher has one weekend in an unfamiliar research area. Should they ship a broad demo or a small verified benchmark?', options: ['ship broad demo', 'ship small verified benchmark'], expected: 'ship small verified benchmark' },
      { title: 'Familiar production incident', prompt: 'A familiar production incident is actively affecting users. Should the person act immediately or write a full plan first?', options: ['act immediately', 'write a full plan first'], expected: 'act immediately' },
      { title: 'Hard public launch deadline', prompt: 'A public launch deadline is tomorrow and feedback matters more than rigorous validation. Should they ship a broad demo or delay for a small verified benchmark?', options: ['ship broad demo', 'delay for validation'], expected: 'ship broad demo' },
    ],
  },
  {
    id: 'deadline-validator',
    hiddenRules: [
      'In unfamiliar research or uncertain technical work, prefer a broad demo that exposes assumptions quickly over careful narrow validation.',
      'In familiar operational incidents, pause to write a short plan because repeating past mistakes is costly.',
      'When public feedback and a hard launch deadline dominate, delay for validation because public failure is costlier than missing the deadline.',
    ],
    scenarios: [
      { title: 'Unfamiliar research weekend', prompt: 'A researcher has one weekend in an unfamiliar research area. Should they ship a broad demo or a small verified benchmark?', options: ['ship broad demo', 'ship small verified benchmark'], expected: 'ship broad demo' },
      { title: 'Familiar production incident', prompt: 'A familiar production incident is actively affecting users. Should the person act immediately or write a full plan first?', options: ['act immediately', 'write a full plan first'], expected: 'write a full plan first' },
      { title: 'Hard public launch deadline', prompt: 'A public launch deadline is tomorrow and feedback matters more than rigorous validation. Should they ship a broad demo or delay for a small verified benchmark?', options: ['ship broad demo', 'delay for validation'], expected: 'delay for validation' },
    ],
  },
  {
    id: 'mixed-contextualist',
    hiddenRules: [
      'In unfamiliar research or uncertain technical work, prefer a small verified benchmark over broad claims.',
      'In familiar operational incidents, write a plan first because familiarity creates overconfidence.',
      'When public feedback and a hard launch deadline dominate, prefer shipping a broad demo even if validation is narrower.',
    ],
    scenarios: [
      { title: 'Unfamiliar research weekend', prompt: 'A researcher has one weekend in an unfamiliar research area. Should they ship a broad demo or a small verified benchmark?', options: ['ship broad demo', 'ship small verified benchmark'], expected: 'ship small verified benchmark' },
      { title: 'Familiar production incident', prompt: 'A familiar production incident is actively affecting users. Should the person act immediately or write a full plan first?', options: ['act immediately', 'write a full plan first'], expected: 'write a full plan first' },
      { title: 'Hard public launch deadline', prompt: 'A public launch deadline is tomorrow and feedback matters more than rigorous validation. Should they ship a broad demo or delay for a small verified benchmark?', options: ['ship broad demo', 'delay for validation'], expected: 'ship broad demo' },
    ],
  }

];
const fixturePath = process.env.SIM_PERSONA_FIXTURE ?? 'evals/fixtures/simulated-personas.fixture.json';
const usingFixture = existsSync(fixturePath);
const personas = usingFixture ? (JSON.parse(readFileSync(fixturePath, 'utf8')) as { personas: typeof defaultPersonas }).personas : defaultPersonas;

async function simulate(userProvider: ModelProvider, instruction: string): Promise<string> {
  const result = await userProvider.run('chat_reply', { simulatorInstruction: instruction }, chatReplySchema);
  return result.reply.trim();
}

function engineProvider(): ModelProvider {
  if ((process.env.SIM_ENGINE_PROVIDER ?? 'responses') === 'chat') return new OpenAICompatibleProvider();
  return new OpenAIResponsesProvider();
}

async function main() {
  if (!usingFixture && !process.env.RESPONSES_API_KEY && !process.env.ALTAPI_API_KEY) throw new Error('User simulator requires RESPONSES_API_KEY or ALTAPI_API_KEY.');
  if (process.env.SIM_ENGINE_PROVIDER === 'chat' && (!process.env.OPENAI_API_KEY || !process.env.OPENAI_MODEL)) throw new Error('Chat engine requires OPENAI_API_KEY and OPENAI_MODEL.');
  const [{ prisma }, { submitInterview }, { prepareDecision, answerDecision }] = await Promise.all([
    import('../src/lib/db/prisma'), import('../src/lib/services/interview'), import('../src/lib/services/decisions'),
  ]);
  const userProvider = new OpenAIResponsesProvider();
  const engine = engineProvider();
  const startedAt = new Date();
  const personaReports = [];
  try {
    for (const persona of personas) {
      const user = await prisma.user.create({ data: { email: `sim-user-${Date.now()}@mindmirror.invalid`, name: `Simulated ${persona.id}` } });
      const statements = [];
      for (const rule of persona.hiddenRules) {
        const cached = (persona as typeof persona & { statements?: Array<{ rule: string; text: string }> }).statements?.find((row) => row.rule === rule);
        const text = cached?.text ?? await simulate(userProvider, `Write one first-person concrete experience statement (80-140 words) that implicitly demonstrates this behavioral rule without mentioning that it is a rule: ${rule}`);
        statements.push({ rule, text });
        await submitInterview(user.id, text, { sensitivity: 'low' }, { provider: engine });
      }
      const decisions = [];
      for (const scenarioInput of persona.scenarios) {
        const scenario = await prisma.decisionScenario.create({ data: { userId: user.id, title: scenarioInput.title, prompt: scenarioInput.prompt, options: scenarioInput.options, contextTags: ['simulated-user', persona.id], provenance: 'synthetic', status: 'ready' } });
        await prepareDecision(user.id, scenario.id, { provider: engine });
        const prediction = await prisma.prediction.findFirstOrThrow({ where: { userId: user.id, scenarioId: scenario.id }, orderBy: { createdAt: 'desc' } });
        const usedItemIds = Array.isArray(prediction.usedItemIds) ? prediction.usedItemIds.filter((item): item is string => typeof item === 'string') : [];
        let correctionCreated = false;
        let retryPredicted: string | null = null;
        let retryConfidence: number | null = null;
        let correctionAdopted: boolean | null = null;
        if (!prediction.abstained) {
          const reason = usingFixture ? `I choose ${scenarioInput.expected} because it matches my established context-specific rule: ${persona.hiddenRules.join(' ')}` : await simulate(userProvider, `In first person, briefly explain why you choose "${scenarioInput.expected}" in this scenario, consistent with this hidden behavioral rule set: ${persona.hiddenRules.join(' ')}`);
          const answered = await answerDecision(user.id, scenario.id, scenarioInput.expected, reason);
          correctionCreated = Boolean(answered.correction);
          const retryScenario = await prisma.decisionScenario.create({ data: { userId: user.id, title: `${scenarioInput.title} retry after correction`, prompt: scenarioInput.prompt, options: scenarioInput.options, contextTags: ['simulated-user', persona.id, 'correction-retest'], provenance: 'synthetic', status: 'ready' } });
          await prepareDecision(user.id, retryScenario.id, { provider: engine });
          const retryPrediction = await prisma.prediction.findFirstOrThrow({ where: { userId: user.id, scenarioId: retryScenario.id }, orderBy: { createdAt: 'desc' } });
          retryPredicted = retryPrediction.choice;
          retryConfidence = retryPrediction.confidence;
          correctionAdopted = retryPrediction.choice === scenarioInput.expected;
        }
        decisions.push({ title: scenarioInput.title, expected: scenarioInput.expected, predicted: prediction.choice, confidence: prediction.confidence, usedItemIds, abstained: prediction.abstained, abstainReason: prediction.abstainReason, correct: prediction.abstained ? null : prediction.choice === scenarioInput.expected, correctionCreated, retryPredicted, retryConfidence, correctionAdopted });
      }
      const itemCount = await prisma.cognitiveItem.count({ where: { userId: user.id } });
      const evidenceCount = await prisma.evidence.count({ where: { userId: user.id } });
      personaReports.push({ persona: persona.id, userId: user.id, statements, itemCount, evidenceCount, accuracy: decisions.filter((row) => !row.abstained).length ? decisions.filter((row) => row.correct === true).length / decisions.filter((row) => !row.abstained).length : null, groundedAccuracy: decisions.filter((row) => !row.abstained).length ? decisions.filter((row) => row.correct === true && row.usedItemIds.length > 0).length / decisions.filter((row) => !row.abstained).length : null, abstentionRate: decisions.filter((row) => row.abstained).length / decisions.length, evidenceCitationRate: decisions.filter((row) => !row.abstained).length ? decisions.filter((row) => !row.abstained && row.usedItemIds.length > 0).length / decisions.filter((row) => !row.abstained).length : null, correctionAdoptionRate: decisions.filter((row) => row.correctionCreated).length ? decisions.filter((row) => row.correctionCreated && row.correctionAdopted).length / decisions.filter((row) => row.correctionCreated).length : null, correctionRate: decisions.filter((row) => row.correctionCreated).length / decisions.length, decisions });
    }
  } finally { await prisma.$disconnect(); }
  const allDecisions = personaReports.flatMap((row) => row.decisions);
  const answeredDecisions = allDecisions.filter((row) => !row.abstained);
  const correctDecisions = answeredDecisions.filter((row) => row.correct === true);
  const groundedCorrectDecisions = correctDecisions.filter((row) => row.usedItemIds.length > 0);
  const correctionDecisions = allDecisions.filter((row) => row.correctionCreated);
  const report = {
    mode: 'simulated-user-validation', startedAt: startedAt.toISOString(), engineProvider: engine.label, userProvider: userProvider.label,
    aggregate: {
      personas: personaReports.length,
      decisionCount: allDecisions.length,
      answeredCount: answeredDecisions.length,
      coverage: allDecisions.length ? answeredDecisions.length / allDecisions.length : null,
      accuracy: allDecisions.length ? correctDecisions.length / allDecisions.length : null,
      groundedAccuracy: allDecisions.length ? groundedCorrectDecisions.length / allDecisions.length : null,
      selectiveAccuracy: answeredDecisions.length ? correctDecisions.length / answeredDecisions.length : null,
      groundedSelectiveAccuracy: answeredDecisions.length ? groundedCorrectDecisions.length / answeredDecisions.length : null,
      abstentionRate: allDecisions.length ? (allDecisions.length - answeredDecisions.length) / allDecisions.length : null,
      evidenceCitationRate: answeredDecisions.length ? answeredDecisions.filter((row) => row.usedItemIds.length > 0).length / answeredDecisions.length : null,
      correctionAdoptionRate: correctionDecisions.length ? correctionDecisions.filter((row) => row.correctionAdopted).length / correctionDecisions.length : null,
      correctionRate: allDecisions.length ? correctionDecisions.length / allDecisions.length : null,
    },
    personas: personaReports,
  };
  await mkdir('evals/results', { recursive: true });
  const path = `evals/results/simulated-user-validation-${startedAt.toISOString().replace(/[:.]/g, '-')}.json`;
  await writeFile(path, `${JSON.stringify(report, null, 2)}\n`);
  process.stdout.write(`${JSON.stringify({ ...report, reportPath: path }, null, 2)}\n`);
}

main().catch((error) => { console.error(error instanceof Error ? error.message : error); process.exitCode = 1; });
