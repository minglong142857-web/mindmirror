import { readFileSync, writeFileSync } from 'node:fs';

const input=process.argv[2]??'evals/baselines/learning-curve-qwen-2026-11-28.json';
const output=process.argv[3]??'docs/reports/learning-curve-qwen-2026-11-28.md';
type Metric={stage:number;arm?:string;questionType?:string;n:number;correctReleased:number;wrongReleased:number;abstentions:number;reasonHits:number};
type Failure={personaId:string;stage:number;arm:string;questionId:string;questionType:string;choice:string;expectedChoice?:string;reason?:string};
type Report={mainResultPer100?:Array<{stage:number;correctReleasedDelta:number;wrongReleasedDelta:number}>;byStageArm?:Metric[];correctionMigration?:Array<{arm:string;beforeCorrectionRound6:Metric;afterCorrectionRound12:Metric;overcorrectionRound12:Metric}>;byType?:Metric[];reversalPairBothCorrectRate?:number;byPersona?:Array<{personaId:string;stages:Array<{stage:number;B:Metric;C:Metric}>}>;failureExamples?:Failure[];providerTotals?:{calls:number;inputTokens:number;outputTokens:number;totalTokens:number;latencyMs:number}};
const x=JSON.parse(readFileSync(input,'utf8')) as Report;
const pct=(n:number,d:number)=>d?`${(100*n/d).toFixed(1)}%`:'n/a';
const row=(r:Metric)=>`| ${r.stage} | ${r.arm} | ${r.n} | ${r.correctReleased} | ${r.wrongReleased} | ${r.abstentions} | ${pct(r.abstentions,r.n)} | ${r.reasonHits} |`;
const typeRows=(x.byType??[]).filter((r)=>r.arm==='C').map((r)=>`| ${r.stage} | ${r.questionType} | ${r.n} | ${r.correctReleased} | ${r.wrongReleased} | ${r.abstentions} | ${r.reasonHits} |`).join('\n');
const personaRows=(x.byPersona??[]).map((p)=>`| ${p.personaId} | ${p.stages.map((s)=>`${s.stage}: B ${s.B.correctReleased}/${s.B.n}, C ${s.C.correctReleased}/${s.C.n}`).join('<br>')} |`).join('\n');
const failures=(x.failureExamples??[]).slice(0,10).map((r)=>`| ${r.personaId} | ${r.stage} | ${r.arm} | ${r.questionId} | ${r.questionType} | ${r.choice} | ${r.expectedChoice ?? ''} | ${(r.reason??'').replaceAll('|','/').slice(0,180)} |`).join('\n');
const mainSeries=x.mainResultPer100??[];
const lastMain=mainSeries[mainSeries.length-1];
const curveConclusion=lastMain?lastMain.correctReleasedDelta>0?'MindMirror ended above the raw-chat baseline in this run.':lastMain.correctReleasedDelta===0?'MindMirror ended tied with the raw-chat baseline in this run.':`MindMirror ended below the raw-chat baseline in this run: at round ${lastMain.stage}, correct released delta was ${lastMain.correctReleasedDelta.toFixed(1)} per 100 and wrong released delta was ${lastMain.wrongReleasedDelta.toFixed(1)} per 100. This negative result is reported as-is.`:'Main-result series unavailable.';
const md=`# Learning-curve benchmark: Qwen3.5-35B-A3B real-API synthetic evaluation

This report is generated from committed scored rows. It uses synthetic personas and synthetic unseen questions only. It is a real API measurement of the configured Qwen-compatible endpoint, not an offline Mock demonstration and not real-user validation.

## Main result

Interpretation unit: per 100 unseen question predictions at each dialogue stage, MindMirror minus direct raw-chat reading.

| dialogue round | correct released delta per 100 | wrong released delta per 100 |
|---:|---:|---:|
${(x.mainResultPer100??[]).map((r)=>`| ${r.stage} | ${r.correctReleasedDelta.toFixed(1)} | ${r.wrongReleasedDelta.toFixed(1)} |`).join('\n')}

Positive correct delta means MindMirror correctly released more answers than raw-chat reading. Positive wrong delta means it also released more wrong answers.

## Observed conclusion

${curveConclusion}

The curve is not monotonic evidence of “more chat always helps MindMirror”: round 3 has a small positive correct-release delta, round 6 is tied on correct releases with fewer wrong releases, and round 12 regresses after correction feedback. See the per-type table for the boundary/over-correction failures behind that regression.

## Coverage and release quality

| round | arm | n | correct released | wrong released | abstentions | abstention rate | primary-reason hits |
|---:|---|---:|---:|---:|---:|---:|---:|
${(x.byStageArm??[]).map(row).join('\n')}

Arms: A scenario-only; B raw transcript; C MindMirror evidence chain. A/B/C use the same configured base model and temperature. Scenario-only A predictions are made once at round 0 and reused unchanged for later rounds; rows reconstructed during shard merging are explicitly marked as offlineReconstructedA. C additionally uses existing citation validation, evidence caps, and selective abstention. A/B use the same confidence threshold but do not have cognitive-item citations, so the strict item-citation rule is not applicable to them.

## Correction migration and over-correction

| arm | correction-transfer correct/n before round 6 | correction-transfer correct/n after round 12 | overcorrection-control correct/n at round 12 |
|---|---:|---:|---:|
${(x.correctionMigration??[]).map((m)=>`| ${m.arm} | ${m.beforeCorrectionRound6.correctReleased}/${m.beforeCorrectionRound6.n} | ${m.afterCorrectionRound12.correctReleased}/${m.afterCorrectionRound12.n} | ${m.overcorrectionRound12.correctReleased}/${m.overcorrectionRound12.n} |`).join('\n')}

## C by question type

| round | type | n | correct released | wrong released | abstentions | reason hits |
|---:|---|---:|---:|---:|---:|---:|
${typeRows}

## Rule reversal

Overall both-correct reversal-pair rate: ${((x.reversalPairBothCorrectRate??0)*100).toFixed(1)}%.

## Per-user paired results

Each cell is correct released / total questions for B vs C at that round.

| persona | rounds |
|---|---|
${personaRows}

## Failure examples

| persona | round | arm | question | type | predicted | expected | reason excerpt |
|---|---:|---|---|---|---|---|---|
${failures}

## Telemetry

${x.providerTotals?`API calls: ${x.providerTotals.calls}; input tokens: ${x.providerTotals.inputTokens}; output tokens: ${x.providerTotals.outputTokens}; total tokens: ${x.providerTotals.totalTokens}; provider latency sum: ${(x.providerTotals.latencyMs/1000).toFixed(1)}s.`:'Telemetry unavailable in recomputed file.'}

## Scope and caveats

- 8 synthetic personas, 12 dialogue turns per persona, 6 unseen questions per persona (48 persona-question instances per arm per round).
- Standard answers are pre-registered in the scoring fixture and are not included in prediction inputs.
- The benchmark measures service behavior under synthetic, explicitly stated rules. It does not establish real-user personalization, psychometric validity, or statistical generalization.
- If the curve does not rise or does not exceed baseline, that negative result is reported as-is.
`;
writeFileSync(output,md);console.log(output);
