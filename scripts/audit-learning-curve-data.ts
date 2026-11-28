import { readFileSync } from 'node:fs';

const rowsPath=process.argv[2]??'evals/baselines/learning-curve-qwen-rows-2026-11-28.jsonl';
const rows=readFileSync(rowsPath,'utf8').trim().split('\n').filter(Boolean).map((line)=>JSON.parse(line) as Record<string,unknown>);
const scoring=JSON.parse(readFileSync('evals/fixtures/learning-curve-scoring.fixture.json','utf8')) as {answers:Record<string,{expectedChoice:string;expectedReason:string}>};
const missingSealing=rows.filter((row)=>typeof row.sealedAt!=='string');
const answerFields=rows.filter((row)=>'expectedChoice' in row||'expectedReason' in row);
const unknownQuestions=rows.filter((row)=>!scoring.answers[String(row.questionId)]);
const correctionRows=rows.filter((row)=>row.questionType==='correction-transfer');
const controlRows=rows.filter((row)=>row.questionType==='overcorrection-control');
const reused=rows.filter((row)=>row.reusedScenarioOnlyPredictionFromRound0===true);
const result={rowsPath,rowCount:rows.length,checks:{sealedRowsHaveNoExpectedAnswerFields:answerFields.length===0,allRowsHaveSealedTimestamp:missingSealing.length===0,allQuestionsHaveScoringKey:unknownQuestions.length===0,correctionTransferUsesDedicatedQuestionType:correctionRows.length>0,overcorrectionUsesDifferentControlQuestionType:controlRows.length>0},counts:{answerFieldViolations:answerFields.length,missingSealing:missingSealing.length,unknownQuestions:unknownQuestions.length,correctionTransferRows:correctionRows.length,overcorrectionControlRows:controlRows.length,reusedScenarioOnlyRows:reused.length},note:'Raw rows are sealed prediction rows before scoring. Expected answers exist only in the scoring fixture/report output, not in raw prediction rows.'};
console.log(JSON.stringify(result,null,2));
if(Object.values(result.checks).some((ok)=>!ok))process.exitCode=1;
