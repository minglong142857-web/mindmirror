import 'dotenv/config';
import { extractTokenUsage, estimateTextCost } from '../core/cost';
import { prisma } from '../src/lib/db/prisma';

function usageFromMeta(meta: unknown): unknown {
  if (!meta || typeof meta !== 'object' || Array.isArray(meta)) return undefined;
  const providerRun = (meta as Record<string, unknown>).providerRun;
  if (!providerRun || typeof providerRun !== 'object' || Array.isArray(providerRun)) return undefined;
  if ((providerRun as Record<string, unknown>).usage !== undefined) return (providerRun as Record<string, unknown>).usage;
  const aggregate = providerRun as Record<string, unknown>;
  return { input_tokens: aggregate.inputTokens, output_tokens: aggregate.outputTokens, total_tokens: aggregate.totalTokens };
}

async function main() {
  const runs = await prisma.modelRun.findMany({ orderBy: { createdAt: 'asc' } });
  const rows = runs.map((run) => {
    const usage = extractTokenUsage(usageFromMeta(run.resultMeta));
    return { id: run.id, purpose: run.purpose, provider: run.provider, createdAt: run.createdAt, ...usage };
  }).filter((row) => row.inputTokens || row.outputTokens);
  const totals = rows.reduce((sum, row) => ({ inputTokens: sum.inputTokens + row.inputTokens, outputTokens: sum.outputTokens + row.outputTokens, totalTokens: sum.totalTokens + row.totalTokens }), { inputTokens: 0, outputTokens: 0, totalTokens: 0 });
  const byPurpose = Object.fromEntries(Object.entries(Object.groupBy(rows, (row) => row.purpose)).map(([purpose, group]) => [purpose, group!.reduce((sum, row) => ({ inputTokens: sum.inputTokens + row.inputTokens, outputTokens: sum.outputTokens + row.outputTokens, totalTokens: sum.totalTokens + row.totalTokens, runs: sum.runs + 1 }), { inputTokens: 0, outputTokens: 0, totalTokens: 0, runs: 0 })]));
  const report = {
    generatedAt: new Date().toISOString(),
    pricingAssumption: 'simple-estimate-not-invoice; independent-review simple rates input $0.5/M output $2.5/M, 7.2 CNY/USD',
    rowsWithUsage: rows.length,
    totals,
    estimatedCost: estimateTextCost(totals, { inputUsdPerMillion: 0.5, outputUsdPerMillion: 2.5 }),
    byPurpose,
  };
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  await prisma.$disconnect();
}

main().catch(async (error) => { console.error(error instanceof Error ? error.message : error); await prisma.$disconnect(); process.exitCode = 1; });
