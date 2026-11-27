import { readdirSync, readFileSync } from 'node:fs';

type PurposeMetric = { successRate: number | null; meanLatencyMs: number | null; inputTokens: number; outputTokens: number };
type Report = { byPurpose: Record<string, PurposeMetric> };

const read = <T>(path: string): T => JSON.parse(readFileSync(path, 'utf8')) as T;
const latestReport = () => readdirSync('evals/results').filter((name) => name.startsWith('responses-provider-')).sort().at(-1);

function compare(baseline: Report, current: Report) {
  const rows = Object.keys(baseline.byPurpose).flatMap((purpose) => {
    const before = baseline.byPurpose[purpose];
    const after = current.byPurpose[purpose];
    if (!after) return [{ purpose, kind: 'missing-purpose', before: null, after: null, regression: true }];
    const checks = [
      { kind: 'success-rate-drop', before: before.successRate, after: after.successRate, regression: (after.successRate ?? 0) < (before.successRate ?? 0) },
      { kind: 'latency-regression', before: before.meanLatencyMs, after: after.meanLatencyMs, regression: (after.meanLatencyMs ?? 0) > (before.meanLatencyMs ?? 0) * 1.25 },
      { kind: 'output-token-regression', before: before.outputTokens, after: after.outputTokens, regression: after.outputTokens > before.outputTokens * 1.25 },
    ];
    return checks.filter((row) => row.regression).map((row) => ({ purpose, ...row }));
  });
  return { ok: rows.length === 0, regressions: rows };
}

const baselinePath = process.argv[2] ?? 'evals/baselines/sol-gpt-6.2-sol-high-2026-11-28.json';
const reportName = process.argv[3] ?? latestReport();
if (!reportName) throw new Error('No evals/results/responses-provider-*.json report found.');
const currentPath = reportName.startsWith('evals/') ? reportName : `evals/results/${reportName}`;
const result = compare(read<Report>(baselinePath), read<Report>(currentPath));
process.stdout.write(`${JSON.stringify({ baselinePath, currentPath, ...result }, null, 2)}\n`);
if (!result.ok) process.exitCode = 1;
