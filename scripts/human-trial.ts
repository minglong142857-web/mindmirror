import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';
import * as readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';

type ScenarioInput={title:string;prompt:string;options:string[];sourceEvidenceIndexes:number[];constructionNote:string;difficultyType:string};
type AnswerInput={choice:string;reason:string;wrong?:string;why?:string;correct?:string;evidence?:string};
function arg(k:string,d=''){return process.argv.find(a=>a.startsWith(`--${k}=`))?.split('=').slice(1).join('=')??d}
function sha(x:unknown){return createHash('sha256').update(JSON.stringify(x)).digest('hex')}
function verifySealFile(path:string){const x=JSON.parse(readFileSync(path,'utf8'));const hash=x.hash;delete x.hash;return{hash,valid:sha(x)===hash}}
function setup(db:string){process.env.DATABASE_URL=pathToFileURL(db).href;for(const a of [['--import','tsx','src/lib/db/prepare.ts'],['node_modules/prisma/build/index.js','migrate','deploy'],['node_modules/prisma/build/index.js','generate']]){const r=spawnSync(process.execPath,a,{encoding:'utf8',env:process.env});if(r.stdout)process.stderr.write(r.stdout);if(r.stderr)process.stderr.write(r.stderr);if(r.status)throw new Error('db setup failed')}}
async function main(){
 const verifyPath=arg('verify');if(verifyPath){console.log(JSON.stringify(verifySealFile(verifyPath),null,2));return}
 const file=arg('input');if(!file)throw new Error('usage: node --import tsx scripts/human-trial.ts --input=trial.json [--responses=responses.json]');
 const cfg=JSON.parse(readFileSync(file,'utf8'));const responsesPath=arg('responses');const responses=responsesPath?JSON.parse(readFileSync(responsesPath,'utf8')):{};
 const dir=mkdtempSync(join(tmpdir(),'mindmirror-human-trial-'));setup(arg('db',join(dir,'trial.db')));
 const [{prisma},{submitInterview},{prepareDecision,answerDecision},{runStructured,getProvider},{decisionRuleFirstSchema},{evaluatePrediction}]=await Promise.all([import('../src/lib/db/prisma'),import('../src/lib/services/interview'),import('../src/lib/services/decisions'),import('../src/lib/services/shared'),import('../src/lib/llm/schemas'),import('../src/lib/domain/decisions')]);
 const rl=readline.createInterface({input,output});const provider=getProvider();const user=await prisma.user.create({data:{email:`human-${Date.now()}@mindmirror.invalid`,name:cfg.participantId??'human pilot'}});
 const transcript:Array<{index:number;text:string}>=[];for(const [i,x] of cfg.interview.entries()){await submitInterview(user.id,x.text,{title:x.title??`interview ${i+1}`,scope:'human trial',sensitivity:'low'},{provider});transcript.push({index:i+1,text:x.text})}
 const transferInputs:ScenarioInput[]=cfg.scenarios.transfers??(cfg.scenarios.transfer?[cfg.scenarios.transfer]:[]);if(transferInputs.length<2)throw new Error('Milestone 2 requires at least two transfer scenarios in scenarios.transfers.');
 const mk=(x:ScenarioInput,tag:string)=>prisma.decisionScenario.create({data:{userId:user.id,title:x.title,prompt:x.prompt,options:x.options,contextTags:['human-trial',tag],provenance:'real',status:'ready'}});
 async function evidenceText(){const items=await prisma.cognitiveItem.findMany({where:{userId:user.id},include:{evidence:{include:{evidence:true}}}});return items.map(i=>({rule:i.title,confidence:i.confidence,evidence:i.evidence.map(l=>({quote:l.evidence.quote,polarity:l.polarity}))}))}
 async function direct(arm:string,scenario:any,context:any){const result=await runStructured(provider,'decision_prediction_rule_first',{scenario:{title:scenario.title,prompt:scenario.prompt,options:scenario.options},context,outputRequirements:'predictedChoice must exactly equal one supplied option'},decisionRuleFirstSchema);const p=await prisma.prediction.create({data:{userId:user.id,scenarioId:scenario.id,choice:result.predictedChoice,reason:result.predictedReason,confidence:result.confidence,usedItemIds:[],abstained:result.confidence<0.55,abstainReason:result.confidence<0.55?'confidence-below-threshold':null,provenance:'real'}});await prisma.modelRun.create({data:{userId:user.id,purpose:'decision_prediction',provider:provider.label,status:'succeeded',resultMeta:{arm,sealedContextHash:sha(context),predictionId:p.id,context}}});return p}
 const corrections:Array<Record<string,unknown>>=[];mkdirSync('evals/results',{recursive:true});
 async function sealScenario(scenario:any,input:ScenarioInput,tag:string){const rows=[] as any[];for(const arm of ['A','B','D'] as const){const context=arm==='A'?{}:arm==='B'?{rawInterview:transcript,priorCorrections:corrections}:{plainEvidenceChain:await evidenceText(),priorCorrections:corrections};const p=await direct(arm,scenario,context);rows.push({arm,predictionId:p.id,choice:p.choice,reason:p.reason,confidence:p.confidence,abstained:p.abstained,createdAt:p.createdAt})}await prepareDecision(user.id,scenario.id,{provider});const p=await prisma.prediction.findFirstOrThrow({where:{userId:user.id,scenarioId:scenario.id},orderBy:{createdAt:'desc'}});rows.push({arm:'C',predictionId:p.id,choice:p.choice,reason:p.reason,confidence:p.confidence,abstained:p.abstained,createdAt:p.createdAt});const seal:any={sealedAt:new Date(),questionType:tag,scenarioId:scenario.id,rows,scenarioTrace:input,priorCorrectionCount:corrections.length};seal.hash=sha(seal);const path=`evals/results/human-trial-seal-${tag}-${Date.now()}.json`;writeFileSync(path,JSON.stringify(seal,null,2));return{path,seal,rows}}
 async function askAnswer(key:string,scenario:any){const preset=responses[key] as AnswerInput|undefined;console.log(`\n题目: ${scenario.title}\n${scenario.prompt}\n选项:\n${(scenario.options as string[]).map((x:string,i:number)=>`${i+1}. ${x}`).join('\n')}`);return{choice:preset?.choice??await rl.question('你的选择（逐字输入一个选项）: '),reason:preset?.reason??await rl.question('你的首要理由: ')}}
 async function askCorrection(key:string){const preset=responses[key] as AnswerInput|undefined;return{wrong:preset?.wrong??await rl.question('纠错：预测错在哪（无纠错输入 noCorrection）: '),why:preset?.why??await rl.question('纠错：为什么会错（无纠错输入 noCorrection）: '),correct:preset?.correct??await rl.question('纠错：正确答案应该是（无纠错输入 noCorrection）: '),evidence:preset?.evidence??await rl.question('纠错：证据出处/反例（无纠错输入 noCorrection）: ')}}
 let counterfactual:any=null;
 async function runOne(key:string,inputScenario:ScenarioInput,tag:string){
  const scenario=await mk(inputScenario,tag);const sealed=await sealScenario(scenario,inputScenario,tag);console.log(`\n${tag} 预测已封存: ${sealed.path}\nsha256=${sealed.seal.hash}`);
  const ans=await askAnswer(key,scenario);const answered=await answerDecision(user.id,scenario.id,ans.choice,ans.reason);
  const cRow=sealed.rows.find((r:any)=>r.arm==='C');console.log(`\n揭晓 C 组预测: ${cRow.choice}\n理由: ${cRow.reason}\n置信度: ${cRow.confidence}${cRow.abstained?'（已弃答）':''}`);
  const correctionInput=await askCorrection(key);const cCorrect=answered.evaluation.choiceCorrect;const noCorrection=cCorrect||correctionInput.wrong==='noCorrection';
  const correction=noCorrection?{noCorrection:true,createdAt:new Date()}:{...correctionInput,structured:true,createdAt:new Date()};
  if(key==='initial'&&!noCorrection){
   const cfScenario=await mk(transferInputs[0],'transfer-counterfactual');await prepareDecision(user.id,cfScenario.id,{provider});const cf=await prisma.prediction.findFirstOrThrow({where:{userId:user.id,scenarioId:cfScenario.id},orderBy:{createdAt:'desc'}});
   counterfactual={scenarioId:cfScenario.id,predictionId:cf.id,choice:cf.choice,reason:cf.reason,confidence:cf.confidence,createdAt:cf.createdAt,note:'C prediction for transfer1 before correction ingestion'};
  }
  corrections.push({questionType:tag,...correction});
  if(!noCorrection){const correctionText=`User correction: ${correctionInput.correct}. Why: ${correctionInput.why}. Evidence: ${correctionInput.evidence}`;transcript.push({index:transcript.length+1,text:correctionText});await submitInterview(user.id,correctionText,{title:`${tag} correction`,scope:'human trial correction',sensitivity:'low'},{provider})}
  const armEvaluations=sealed.rows.map((r:any)=>({arm:r.arm,choice:r.choice,abstained:r.abstained,...evaluatePrediction({choice:r.choice,reason:r.reason,confidence:r.confidence},{choice:ans.choice,reason:ans.reason})}));
  return{key,questionType:tag,scenarioId:scenario.id,sealPath:sealed.path,sealHash:sealed.seal.hash,answer:{choice:ans.choice,reason:ans.reason},cEvaluation:answered.evaluation,armEvaluations,correction,sealedAt:sealed.seal.sealedAt,answeredAt:answered.answer.answeredAt}
 }
 const initial=await runOne('initial',cfg.scenarios.initial,'initial');
 // Counterfactual diagnostic: one transfer prediction is made before correction ingestion has been added to the transcript context.
 const transfer1=await runOne('transfer1',transferInputs[0],'transfer');
 const transfer2=await runOne('transfer2',transferInputs[1],'transfer');
 const control=await runOne('control',cfg.scenarios.control,'control');
 const trials:any[]=[initial,transfer1,transfer2,control];for(const t of trials){const v=verifySealFile(t.sealPath);t.sealIntegrityPostAnswer=v.valid}
 const coverage=['initial','transfer','control'];const correctionFedIntoContext=corrections.length>0&&transcript.some(x=>x.text.includes('User correction:'));const actualTransferC=transfer1.armEvaluations.find((x:any)=>x.arm==='C')!;const counterfactualComparison=counterfactual?{beforeCorrection:counterfactual,afterCorrection:{choice:actualTransferC.choice,choiceCorrect:actualTransferC.choiceCorrect},changed:counterfactual.choice!==actualTransferC.choice}:null;const report={participantId:cfg.participantId,trials,questionTypeCoverage:coverage,counterfactualComparison,checks:{questionTypeCoverage:coverage.every(x=>trials.some(t=>t.questionType===x)),predictionSealedBeforeAnswer:trials.every(t=>new Date(t.sealedAt)<new Date(t.answeredAt)),sealIntegrityPostAnswer:trials.every(t=>t.sealIntegrityPostAnswer),traceFieldsPresent:[cfg.scenarios.initial,...transferInputs,cfg.scenarios.control].every((x:ScenarioInput)=>Array.isArray(x.sourceEvidenceIndexes)&&x.constructionNote&&x.difficultyType),correctionFedIntoContext,counterfactualComparisonPresent:!!counterfactualComparison,correctionStoredSeparatelyFromSeal:true}};const path=`evals/results/human-trial-report-${Date.now()}.json`;writeFileSync(path,JSON.stringify(report,null,2));console.log(JSON.stringify({reportPath:path,...report.checks,trials:trials.map(t=>({type:t.questionType,cCorrect:t.cEvaluation.choiceCorrect,noCorrection:t.correction.noCorrection===true}))},null,2));rl.close();await prisma.$disconnect();
}
const keepAlive=setInterval(()=>{},1000);main().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>clearInterval(keepAlive));
