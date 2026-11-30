import 'dotenv/config';
import { spawnSync } from 'node:child_process';
import { appendFileSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { z } from 'zod';
import { OpenAICompatibleProvider } from '../src/lib/llm/providers/openai-compatible';
import { evaluatePrediction } from '../src/lib/domain/decisions';
import { memoryConsolidationEnabled } from '../core/consolidation';
import { extractTokenUsage } from '../core/cost';
import { decisionRuleFirstSchema } from '../src/lib/llm/schemas';
import { runStructured } from '../src/lib/services/shared';

type Question={id:string;personaId:string;type:string;pairId?:string;title:string;prompt:string;options:string[]};
type BenchmarkRow=Record<string, unknown> & {stage:number;arm:string;abstained:boolean;correct:boolean;reasonHit:boolean;personaId:string;questionId:string;pairId:string|null};
type Persona={id:string;label:string;dialogue:Array<{round:number;text:string}>};
const stages=[0,3,6,12];
const scratch=mkdtempSync(join(tmpdir(),'mindmirror-learning-curve-'));
if(!process.env.BENCH_DATABASE_URL) process.env.DATABASE_URL=`file:${join(scratch,'learning-curve.db')}`; else process.env.DATABASE_URL=process.env.BENCH_DATABASE_URL;
function setup(args:string[]){const r=spawnSync(process.execPath,args,{encoding:'utf8',env:process.env});if(r.stdout)process.stderr.write(r.stdout);if(r.stderr)process.stderr.write(r.stderr);if(r.status)throw new Error(args.join(' '))}
function argNum(name:string,fallback:number){const hit=process.argv.find(a=>a.startsWith(`--${name}=`));return hit?Number(hit.split('=')[1]):fallback}
function argValue(name:string){const hit=process.argv.find(a=>a.startsWith(`--${name}=`));return hit?hit.split('=').slice(1).join('='):undefined}
function envPositiveNum(name:string,fallback:number){const configured=Number(process.env[name]??fallback);return Number.isFinite(configured)&&configured>0?configured:fallback}
function envNonNegativeNum(name:string,fallback:number){const configured=Number(process.env[name]??fallback);return Number.isFinite(configured)&&configured>=0?configured:fallback}
async function mapPool<T,R>(items:T[],size:number,fn:(x:T)=>Promise<R>){const out:R[]=[];let i=0;await Promise.all(Array.from({length:size},async()=>{while(i<items.length){const x=items[i++];out.push(await fn(x))}}));return out}
function usageFromMeta(meta: unknown) {
 const row=meta && typeof meta==='object' && !Array.isArray(meta) ? meta as Record<string,unknown> : {};
 const providerRun=row.providerRun && typeof row.providerRun==='object' && !Array.isArray(row.providerRun) ? row.providerRun as Record<string,unknown> : row;
 const lastRun=providerRun.lastRun && typeof providerRun.lastRun==='object' && !Array.isArray(providerRun.lastRun) ? providerRun.lastRun as Record<string,unknown> : {};
 const usage=extractTokenUsage(providerRun.usage??lastRun.usage);
 const inputTokens=typeof providerRun.inputTokens==='number'?providerRun.inputTokens:usage.inputTokens;
 const outputTokens=typeof providerRun.outputTokens==='number'?providerRun.outputTokens:usage.outputTokens;
 const totalTokens=typeof providerRun.totalTokens==='number'?providerRun.totalTokens:usage.totalTokens;
 return {latencyMs:typeof providerRun.latencyMs==='number'?providerRun.latencyMs:0,calls:typeof providerRun.calls==='number'?providerRun.calls:1,inputTokens,outputTokens,totalTokens};
}
function addUsage(a:ReturnType<typeof usageFromMeta>,b:ReturnType<typeof usageFromMeta>){return{latencyMs:a.latencyMs+b.latencyMs,calls:a.calls+b.calls,inputTokens:a.inputTokens+b.inputTokens,outputTokens:a.outputTokens+b.outputTokens,totalTokens:a.totalTokens+b.totalTokens}}
async function main(){
 const consolidationOverride=argValue('consolidation');
 if(consolidationOverride!==undefined) process.env.MINDMIRROR_CONSOLIDATION_ENABLED=consolidationOverride;
 const consolidationEnabled=memoryConsolidationEnabled();
 setup(['--import','tsx','src/lib/db/prepare.ts']);setup(['node_modules/prisma/build/index.js','migrate','deploy']);setup(['node_modules/prisma/build/index.js','generate']);
 const [{prisma},{submitInterview},{prepareDecision}]=await Promise.all([import('../src/lib/db/prisma'),import('../src/lib/services/interview'),import('../src/lib/services/decisions')]);
 const fixturePath=argValue('fixture')??'evals/fixtures/learning-curve-public.fixture.json';
 const scoringPath=argValue('scoring')??'evals/fixtures/learning-curve-scoring.fixture.json';
 const fixture=JSON.parse(readFileSync(fixturePath,'utf8')) as {version?:string;stages?:number[];personas:Persona[];questions:Question[]};
 mkdirSync('evals/results',{recursive:true});
 const stamp=new Date().toISOString().replace(/[:.]/g,'-');
 const rowsPath=`evals/results/learning-curve-rows-${stamp}.jsonl`;
 const maxQuestionsPerPersona=Math.min(...fixture.personas.map(persona=>fixture.questions.filter(question=>question.personaId===persona.id).length));
 const personaLimit=argNum('personas',fixture.personas.length), questionLimit=argNum('questions',maxQuestionsPerPersona), workers=argNum('workers',4), offset=argNum('offset',0);
 const personaIdsArg=(process.argv.find(a=>a.startsWith('--personaIds='))??'').split('=')[1];
 const questionIdsArg=(process.argv.find(a=>a.startsWith('--questionIds='))??'').split('=')[1];
 const selectedQuestionIds=questionIdsArg?new Set(questionIdsArg.split(',').map((id)=>id.trim()).filter(Boolean)):null;
 const stageArg=(process.argv.find(a=>a.startsWith('--stages='))??'').split('=')[1];
 const selectedStages=stageArg?stageArg.split(',').map(Number):null;
 const fixtureStages=Array.isArray(fixture.stages)&&fixture.stages.length?fixture.stages:stages;
 const activeStages=selectedStages??fixtureStages;
 const skipA=process.argv.includes('--skipA=1')||process.argv.includes('--skipA');
 let personas=fixture.personas.slice(offset,offset+personaLimit);
 if(personaIdsArg){const wanted=new Set(personaIdsArg.split(','));personas=fixture.personas.filter(p=>wanted.has(p.id));}
 const started=Date.now();
 const ingestionAudit:Array<{personaId:string;stage:number;roundsIngested:number;ingestionErrorCount:number;cognitiveItemCount:number;activeCognitiveItemCount:number;canonicalCognitiveItemCount:number;supersededCognitiveItemCount:number;evidenceCount:number;interviewModelRunCount:number;consolidationModelRunCount:number}>=[];
 async function runPersona(persona:Persona){
  const provider=new OpenAICompatibleProvider();
  const rows=[] as Record<string,unknown>[];
  const scenarioOnlyCache=new Map<string,Record<string,unknown>>();
  const personaQuestions=fixture.questions.filter(q=>q.personaId===persona.id);
  const questions=(selectedQuestionIds?personaQuestions.filter(q=>selectedQuestionIds.has(q.id)):personaQuestions.slice(0,questionLimit));
  if(!questions.length) throw new Error(`No benchmark questions selected for persona ${persona.id}`);
  for(const stage of activeStages){
   const user=await prisma.user.create({data:{email:`learning-${persona.id}-${stage}-${Date.now()}@mindmirror.invalid`,name:`Learning ${persona.id} stage ${stage}`}});
   const transcript=persona.dialogue.filter(t=>t.round<=stage);
   let ingestionErrorCount=0;
   for(const turn of transcript) {
    try {
     await submitInterview(user.id,turn.text,{title:`${persona.id} round ${turn.round}`,scope:'learning curve synthetic',sensitivity:'low'},{provider,skipProbe:true,consolidationEnabled});
    } catch (error) {
     ingestionErrorCount+=1;
     console.error(JSON.stringify({ingestionError:true,personaId:persona.id,stage,round:turn.round,error:error instanceof Error?error.message:String(error)}));
    }
   }
   const [cognitiveItemCount,activeCognitiveItemCount,canonicalCognitiveItemCount,supersededCognitiveItemCount,evidenceCount,interviewModelRunCount,consolidationModelRunCount]=await Promise.all([
    prisma.cognitiveItem.count({where:{userId:user.id}}),
    prisma.cognitiveItem.count({where:{userId:user.id,status:{in:['hypothesis','supported','confirmed','disputed']}}}),
    prisma.cognitiveItem.count({where:{userId:user.id,category:'canonical_rule',status:{in:['hypothesis','supported','confirmed','disputed']}}}),
    prisma.cognitiveItem.count({where:{userId:user.id,status:'superseded'}}),
    prisma.evidence.count({where:{userId:user.id}}),
    prisma.modelRun.count({where:{userId:user.id,purpose:'interview'}}),
    prisma.modelRun.count({where:{userId:user.id,purpose:'consolidation'}}),
   ]);
   ingestionAudit.push({personaId:persona.id,stage,roundsIngested:transcript.length,ingestionErrorCount,cognitiveItemCount,activeCognitiveItemCount,canonicalCognitiveItemCount,supersededCognitiveItemCount,evidenceCount,interviewModelRunCount,consolidationModelRunCount});
   for(const question of questions){
    const scenario=await prisma.decisionScenario.create({data:{userId:user.id,title:question.title,prompt:question.prompt,options:question.options,contextTags:['learning-curve',persona.id,question.type,`stage-${stage}`],provenance:'synthetic',status:'ready'}});
    const inputBase={scenario:{title:question.title,prompt:question.prompt,options:question.options}};
    for(const arm of ['A','B','C'] as const){
     if(skipA&&arm==='A') continue;
     const cacheKey=`${persona.id}:${question.id}`;
     if(arm==='A'&&stage>0&&scenarioOnlyCache.has(cacheKey)){
      const cached=scenarioOnlyCache.get(cacheKey)!;
      const reused={...cached,stage,sealedAt:cached.sealedAt,scenarioId:scenario.id,reusedScenarioOnlyPredictionFromRound0:true};
      rows.push(reused);appendFileSync(rowsPath,JSON.stringify(reused)+'\n');
      continue;
     }
     const sealedAt=new Date(); let choice='',reason='',confidence=0,usedItemIds:string[]=[],abstained=false,abstainReason:string|null=null,runMeta:Record<string,unknown>={},raw:Record<string,unknown>={};
     try {
     if(arm==='C'){
      await prepareDecision(user.id,scenario.id,{provider});
      const prediction=await prisma.prediction.findFirstOrThrow({where:{userId:user.id,scenarioId:scenario.id},orderBy:{createdAt:'desc'}});
      const run=await prisma.modelRun.findFirstOrThrow({where:{userId:user.id,purpose:'decision_prediction'},orderBy:{createdAt:'desc'}});
      choice=prediction.choice;reason=prediction.reason;confidence=prediction.confidence;usedItemIds=Array.isArray(prediction.usedItemIds)?prediction.usedItemIds as string[]:[];abstained=prediction.abstained;abstainReason=prediction.abstainReason;runMeta=(run.resultMeta??{}) as Record<string,unknown>;
     } else {
      const context=arm==='A'?{evidence:[]}:{evidence:transcript.map(t=>({round:t.round,summary:t.text,sensitivity:'low'}))};
      provider.consumeTelemetry();
      const result=await runStructured(provider,'decision_prediction_rule_first',{...inputBase,context,outputRequirements:'Never use null. Use empty strings for applicableRule, triggerConditions, ruleItemId, or uncertaintyNote when they do not apply. The empty-string fallback never applies to predictedChoice: predictedChoice must always exactly equal one supplied option, even when no user rule applies or confidence is low.'},decisionRuleFirstSchema.extend({predictedChoice:z.string().refine(c=>question.options.includes(c),{message:'predictedChoice must exactly equal one supplied option; empty or paraphrased choices are invalid. Express uncertainty through confidence and uncertaintyNote.'})}));
      choice=result.predictedChoice;reason=result.predictedReason;confidence=result.confidence;usedItemIds=[];abstained=confidence<0.55;abstainReason=abstained?'confidence-below-threshold':null;raw={applicableRule:result.applicableRule,triggerConditions:result.triggerConditions};runMeta={providerRun:provider.consumeTelemetry()};
     }
     } catch(error) {
      choice=question.options[0];reason='Provider output could not be validated; row is counted as an abstention failure mode.';confidence=0;usedItemIds=[];abstained=true;abstainReason='provider-output-validation-error';runMeta={providerRun:provider.consumeTelemetry(),providerError:error instanceof Error?error.message:String(error)};
     }
     const row={personaId:persona.id,stage,questionId:question.id,questionType:question.type,pairId:question.pairId??null,arm,scenarioId:scenario.id,sealedAt:sealedAt.toISOString(),choice,abstained,abstainReason,confidence,reason,usedItemIds,ruleFirst:raw,runMeta,scored:false};
     if(arm==='A'&&stage===0)scenarioOnlyCache.set(cacheKey,row);
     rows.push(row);appendFileSync(rowsPath,JSON.stringify(row)+'\n');
    }
   }
  }
  return rows;
 }
 const nested=await mapPool(personas,workers,runPersona);
 // Scoring is deliberately delayed until every arm/stage prediction has been sealed and written.
 const scoring=JSON.parse(readFileSync(scoringPath,'utf8')) as {reasonHitThreshold:number;answers:Record<string,{expectedChoice:string;expectedReason:string;ruleType:string}>};
 const rows: BenchmarkRow[] = nested.flat().map((row)=>{
  const answer=scoring.answers[row.questionId as string];
  const evaluation=evaluatePrediction({choice:row.choice as string,reason:row.reason as string,confidence:row.confidence as number},{choice:answer.expectedChoice,reason:answer.expectedReason});
  return {...row,expectedChoice:answer.expectedChoice,correct:row.choice===answer.expectedChoice,reasonScore:evaluation.reasonScore,reasonHit:evaluation.reasonScore>=scoring.reasonHitThreshold,scored:true} as unknown as BenchmarkRow;
 });
 const aggregate=(subset:typeof rows)=>({n:subset.length,released:subset.filter(r=>!r.abstained).length,correctReleased:subset.filter(r=>!r.abstained&&r.correct).length,wrongReleased:subset.filter(r=>!r.abstained&&!r.correct).length,abstentions:subset.filter(r=>r.abstained).length,abstentionRate:subset.length?subset.filter(r=>r.abstained).length/subset.length:0,reasonHits:subset.filter(r=>!r.abstained&&r.reasonHit).length});
 const emptyUsage={latencyMs:0,calls:0,inputTokens:0,outputTokens:0,totalTokens:0};
 const dbRuns=await prisma.modelRun.findMany({where:{purpose:{in:['interview','consolidation','decision_prediction']}}});
 let dbUsage={...emptyUsage};
 for(const run of dbRuns) dbUsage=addUsage(dbUsage,usageFromMeta((run.resultMeta??{}) as Record<string,unknown>));
 let rowLevelUsage={...emptyUsage};
 const directBaselineRows=rows.filter(r=>(r.arm==='A'||r.arm==='B')&&r.reusedScenarioOnlyPredictionFromRound0!==true);
 const failedCDecisionRows=rows.filter(r=>r.arm==='C'&&r.abstainReason==='provider-output-validation-error');
 for(const row of [...directBaselineRows,...failedCDecisionRows]) rowLevelUsage=addUsage(rowLevelUsage,usageFromMeta(row.runMeta));
 const providerTotals={...addUsage(dbUsage,rowLevelUsage),databaseModelRuns:dbRuns.length,directBaselineModelRuns:directBaselineRows.length,failedCDecisionRows:failedCDecisionRows.length};
 const byStageArm=activeStages.flatMap(stage=>['A','B','C'].map(arm=>({stage,arm,...aggregate(rows.filter(r=>r.stage===stage&&r.arm===arm))})));
 const delta=byStageArm.filter(x=>x.arm==='C').map(c=>{const b=byStageArm.find(x=>x.stage===c.stage&&x.arm==='B')!;return{stage:c.stage,mindmirrorMinusRawChatPer100:{correctReleased:100*(c.correctReleased-b.correctReleased)/c.n,wrongReleased:100*(c.wrongReleased-b.wrongReleased)/c.n},c,b}});
 const reversalPairs=Array.from(new Set(rows.filter(r=>r.pairId).map(r=>`${r.stage}|${r.arm}|${r.pairId}`))).map(key=>{const [stage,arm,pairId]=key.split('|');const rs=rows.filter(r=>r.stage===Number(stage)&&r.arm===arm&&r.pairId===pairId);return{stage:Number(stage),arm,pairId,bothCorrect:rs.length===2&&rs.every(r=>!r.abstained&&r.correct)}});
 const ingestionSummary={stages:ingestionAudit.length,ingestionErrors:ingestionAudit.reduce((sum,row)=>sum+row.ingestionErrorCount,0),roundsIngested:ingestionAudit.reduce((sum,row)=>sum+row.roundsIngested,0),cognitiveItemsCreated:ingestionAudit.reduce((sum,row)=>sum+row.cognitiveItemCount,0),activeCognitiveItems:ingestionAudit.reduce((sum,row)=>sum+row.activeCognitiveItemCount,0),canonicalCognitiveItems:ingestionAudit.reduce((sum,row)=>sum+row.canonicalCognitiveItemCount,0),supersededCognitiveItems:ingestionAudit.reduce((sum,row)=>sum+row.supersededCognitiveItemCount,0),zeroCognitiveItemStages:ingestionAudit.filter(row=>row.cognitiveItemCount===0).length,interviewModelRuns:ingestionAudit.reduce((sum,row)=>sum+row.interviewModelRunCount,0),consolidationModelRuns:ingestionAudit.reduce((sum,row)=>sum+row.consolidationModelRunCount,0)};
 const report={benchmark:fixture.version??'learning-curve-v1',fixturePath,scoringPath,syntheticDataOnly:true,realApi:true,model:process.env.OPENAI_MODEL,experimentalControls:{memoryConsolidation:{enabled:consolidationEnabled,control:'MINDMIRROR_CONSOLIDATION_ENABLED or --consolidation=on|off',note:'Disabling consolidation skips only the cross-round canonical memory-consolidation pathway; extraction, evidence linking, decision prompting, scoring, fixtures, and baseline arms are unchanged.'}},providerConfig:{timeoutMs:envPositiveNum('MINDMIRROR_PROVIDER_TIMEOUT_MS',120000),maxCompletionTokens:envNonNegativeNum('MINDMIRROR_PROVIDER_MAX_COMPLETION_TOKENS',16384),thinkingBudget:envNonNegativeNum('MINDMIRROR_PROVIDER_THINKING_BUDGET',0)},startedAt:new Date(started).toISOString(),wallClockMs:Date.now()-started,rowsPath,counts:{personas:personas.length,questionsPerPersona:questionsLen(rows),rows:rows.length},stages:activeStages,mainResultPer100:delta.map(d=>({stage:d.stage,correctReleasedDelta:d.mindmirrorMinusRawChatPer100.correctReleased,wrongReleasedDelta:d.mindmirrorMinusRawChatPer100.wrongReleased})),byStageArm,byType:rows.length?activeStages.flatMap(stage=>["A","B","C"].flatMap(arm=>Array.from(new Set(rows.map(r=>r.questionType))).map(questionType=>({stage,arm,questionType,...aggregate(rows.filter(r=>r.stage===stage&&r.arm===arm&&r.questionType===questionType))})))):[],providerTotals,ingestionSummary,ingestionAudit,reversalPairBothCorrectRate:reversalPairs.length?reversalPairs.filter(x=>x.bothCorrect).length/reversalPairs.length:0,reversalPairs,byPersona:personas.map(p=>({personaId:p.id,stages:activeStages.map(stage=>({stage,B:aggregate(rows.filter(r=>r.personaId===p.id&&r.stage===stage&&r.arm==='B')),C:aggregate(rows.filter(r=>r.personaId===p.id&&r.stage===stage&&r.arm==='C'))}))})),failureExamples:rows.filter(r=>!r.abstained&&!r.correct).slice(0,30),rows};
 const reportPath=`evals/results/learning-curve-report-${stamp}.json`;writeFileSync(reportPath,JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({reportPath,rowsPath,mainResultPer100:report.mainResultPer100,byStageArm},null,2));await prisma.$disconnect();
}
function questionsLen(rows:Record<string,unknown>[]){return new Set(rows.map(r=>`${r.personaId}:${r.questionId}`)).size/Math.max(1,new Set(rows.map(r=>r.personaId)).size)}
main().catch(e=>{console.error(e instanceof Error?e.stack??e.message:e);process.exitCode=1});
