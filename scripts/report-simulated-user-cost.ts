import 'dotenv/config';
import { readFileSync, statSync } from 'node:fs';
import { prisma } from '../src/lib/db/prisma';

function aggregateTelemetry(metas: unknown[]) {
  const out = { calls: 0, inputTokens: 0, outputTokens: 0, totalTokens: 0, latencyMs: 0, telemetryRows: 0, cumulative: { calls: 0, inputTokens: 0, outputTokens: 0, totalTokens: 0, latencyMs: 0 } };
  for (const meta of metas) {
    if (!meta || typeof meta !== 'object' || Array.isArray(meta)) continue;
    const run = (meta as Record<string, unknown>).providerRun;
    if (!run || typeof run !== 'object' || Array.isArray(run)) continue;
    const row = run as Record<string, unknown>;
    out.telemetryRows += 1;
    const calls = typeof row.calls === 'number' ? row.calls : 1;
    const inputTokens = typeof row.inputTokens === 'number' ? row.inputTokens : 0;
    const outputTokens = typeof row.outputTokens === 'number' ? row.outputTokens : 0;
    const totalTokens = typeof row.totalTokens === 'number' ? row.totalTokens : 0;
    const latencyMs = typeof row.latencyMs === 'number' ? row.latencyMs : 0;
    out.calls += calls;
    out.inputTokens += inputTokens;
    out.outputTokens += outputTokens;
    out.totalTokens += totalTokens;
    out.latencyMs += latencyMs;
    if (totalTokens >= out.cumulative.totalTokens) out.cumulative = { calls, inputTokens, outputTokens, totalTokens, latencyMs };
  }
  return out;
}

async function main() {
  const rows = [];
  for (const path of process.argv.slice(2)) {
    const report = JSON.parse(readFileSync(path, 'utf8'));
    const userIds = report.personas.map((row: { userId: string }) => row.userId);
    const modelRuns = await prisma.modelRun.findMany({ where: { userId: { in: userIds } } });
    const telemetry = aggregateTelemetry(modelRuns.map((row) => row.resultMeta));
    const wallClockMs = Math.max(0, statSync(path).mtimeMs - Date.parse(report.startedAt));
    const isResponses = String(report.engineProvider).includes('Responses');
    const pricing = isResponses ? { inputUsdPerMillion: 0.5, outputUsdPerMillion: 2.5 } : { inputUsdPerMillion: 0, outputUsdPerMillion: 0 };
    const usd = telemetry.inputTokens / 1e6 * pricing.inputUsdPerMillion + telemetry.outputTokens / 1e6 * pricing.outputUsdPerMillion;
    rows.push({ reportPath: path, engineProvider: report.engineProvider, aggregate: report.aggregate, modelRunRows: modelRuns.length, telemetry, wallClockMs, estimatedCost: { usd: Number(usd.toFixed(8)), cny: Number((usd * 7.2).toFixed(8)), note: isResponses ? 'simple token-rate estimate from per-workflow provider telemetry, not invoice' : 'school endpoint treated as zero marginal out-of-pocket cost; token usage is telemetry, not a billing record' } });
  }
  process.stdout.write(JSON.stringify({ generatedAt: new Date().toISOString(), rows }, null, 2) + '\n');
  await prisma.$disconnect();
}
main().catch(async (error) => { console.error(error instanceof Error ? error.message : error); await prisma.$disconnect(); process.exitCode = 1; });
