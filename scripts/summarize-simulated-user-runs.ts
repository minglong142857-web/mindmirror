import { readFileSync } from 'node:fs';

const mean = (values: number[]) => values.length ? values.reduce((a,b)=>a+b,0)/values.length : null;
const paths = process.argv.slice(2);
const reports = paths.map((path) => ({ path, ...JSON.parse(readFileSync(path,'utf8')) }));
const groups = new Map<string, typeof reports>();
for (const report of reports) groups.set(report.engineProvider, [...(groups.get(report.engineProvider) ?? []), report]);
const summary = Object.fromEntries([...groups.entries()].map(([engine, rows]) => [engine, {
  runs: rows.length,
  accuracy: mean(rows.map((r)=>r.aggregate.accuracy)),
  groundedAccuracy: mean(rows.map((r)=>r.aggregate.groundedAccuracy)),
  evidenceCitationRate: mean(rows.map((r)=>r.aggregate.evidenceCitationRate)),
  correctionAdoptionRate: mean(rows.map((r)=>r.aggregate.correctionAdoptionRate).filter((x)=>typeof x==='number')),
  correctionRate: mean(rows.map((r)=>r.aggregate.correctionRate)),
}]));
process.stdout.write(JSON.stringify({generatedAt:new Date().toISOString(),inputs:paths,summary},null,2)+'\n');
