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

async function main() {
  loadDotEnv();
  const live = process.argv.includes('--live');
  if (!live) {
    process.stdout.write(`${JSON.stringify({ mode: 'dry-run', design: 'interview extraction -> hypothesis update -> probe gate -> persisted evidence/correction audit' }, null, 2)}\n`);
    return;
  }
  if (!process.env.RESPONSES_API_KEY && !process.env.ALTAPI_API_KEY) throw new Error('Missing RESPONSES_API_KEY or ALTAPI_API_KEY.');
  const [{ prisma }, { submitInterview }, { OpenAIResponsesProvider }] = await Promise.all([
    import('../src/lib/db/prisma'), import('../src/lib/services/interview'), import('../src/lib/llm/providers/openai-responses'),
  ]);
  const startedAt = new Date();
  const provider = new OpenAIResponsesProvider();
  const user = await prisma.user.create({ data: { email: `interview-live-${Date.now()}@mindmirror.invalid`, name: 'Synthetic live interview user' } });
  try {
    const first = await submitInterview(user.id, 'When work is uncertain, I usually write down knowns and unknowns before committing.', { sensitivity: 'low', scope: 'uncertain work' }, { provider });
    const second = await submitInterview(user.id, 'More precisely, in familiar incidents I act immediately; writing down unknowns is mainly for unfamiliar or high-uncertainty work.', { sensitivity: 'low', scope: 'boundary clarification' }, { provider });
    const items = await prisma.cognitiveItem.findMany({ where: { userId: user.id }, include: { evidence: { include: { evidence: true } } }, orderBy: { createdAt: 'asc' } });
    const modelRuns = await prisma.modelRun.findMany({ where: { userId: user.id, purpose: 'interview' }, orderBy: { createdAt: 'asc' } });
    const corrections = await prisma.userCorrection.count({ where: { userId: user.id } });
    const report = {
      mode: 'live', startedAt: startedAt.toISOString(), success: true,
      first: { hypothesis: first.hypothesis ? { id: first.hypothesis.id, title: first.hypothesis.title, confidence: first.hypothesis.confidence } : null, bestProbe: first.bestProbe },
      second: { hypothesis: second.hypothesis ? { id: second.hypothesis.id, title: second.hypothesis.title, confidence: second.hypothesis.confidence } : null, bestProbe: second.bestProbe },
      items: items.map((item) => ({ id: item.id, title: item.title, status: item.status, confidence: item.confidence, evidenceLinks: item.evidence.map((link) => ({ polarity: link.polarity, evidenceId: link.evidenceId })) })),
      updateCounts: modelRuns.map((run) => run.resultMeta && typeof run.resultMeta === 'object' && !Array.isArray(run.resultMeta) ? (run.resultMeta as Record<string, unknown>).updateCount ?? null : null),
      corrections,
    };
    await mkdir('evals/results', { recursive: true });
    const path = `evals/results/live-interview-loop-${startedAt.toISOString().replace(/[:.]/g, '-')}.json`;
    await writeFile(path, `${JSON.stringify(report, null, 2)}\n`);
    process.stdout.write(`${JSON.stringify({ ...report, reportPath: path }, null, 2)}\n`);
  } finally { await prisma.$disconnect(); }
}

main().catch((error) => { console.error(error instanceof Error ? error.message : error); process.exitCode = 1; });
