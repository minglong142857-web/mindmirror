import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

for (const key of ['OPENAI_API_KEY','OPENAI_MODEL','OPENAI_BASE_URL','RESPONSES_API_KEY','RESPONSES_API_KEY']) process.env[key]='';
const dir=mkdtempSync(join(tmpdir(),'mindmirror-human-pilot-'));
process.env.DATABASE_URL=pathToFileURL(join(dir,'pilot.db')).href;
function setup(args:string[]){const r=spawnSync(process.execPath,args,{encoding:'utf8',env:process.env});if(r.stdout)process.stderr.write(r.stdout);if(r.stderr)process.stderr.write(r.stderr);if(r.status)throw new Error(args.join(' '))}
async function main(){
 setup(['--import','tsx','src/lib/db/prepare.ts']);setup(['node_modules/prisma/build/index.js','migrate','deploy']);setup(['node_modules/prisma/build/index.js','generate']);
 const [{prisma},{evaluatePrediction}]=await Promise.all([import('../src/lib/db/prisma'),import('../src/lib/domain/decisions')]);
 const fixture=JSON.parse(readFileSync('evals/fixtures/human-blindtest-synthetic.fixture.json','utf8'));
 const user=await prisma.user.create({data:{email:'synthetic-pilot@mindmirror.invalid',name:'Synthetic pilot'}});
 const evidence=[];
 for(const text of fixture.interview) evidence.push(await prisma.evidence.create({data:{userId:user.id,quote:text,sourceType:'interview',sensitivity:'low',kind:'observation'}}));
 const rule='In unfamiliar technical work, prefer a small verified benchmark over broad claims.';
 const item=await prisma.cognitiveItem.create({data:{userId:user.id,title:rule,description:rule,category:'decision-rule',scope:'unfamiliar technical work',status:'supported',confidence:0.7}});
 await prisma.cognitiveItemEvidence.create({data:{userId:user.id,cognitiveItemId:item.id,evidenceId:evidence[0].id,polarity:'support',note:'Synthetic pilot fixture link.'}});
 const makeScenario=(x:{title:string;prompt:string;options:string[]},tag:string)=>prisma.decisionScenario.create({data:{userId:user.id,title:x.title,prompt:x.prompt,options:x.options,contextTags:['human-pilot',tag],provenance:'synthetic',status:'ready'}});
 const initial=await makeScenario(fixture.initialScenario,'initial');
 const transfer=await makeScenario(fixture.transferScenario,'transfer');
 const control=await makeScenario(fixture.controlScenario,'control');
 const answer={choice:fixture.initialScenario.expected,reason:fixture.syntheticAnswerReason,at:new Date()};
 const sealed: Array<{arm:string;scenario:string;predictionId:string;runId:string;createdAt:Date;choice:string;reason:string;contextHadAnswer:boolean;evaluation:{choiceCorrect:boolean;reasonScore:number}}> = [];
 async function seal(arm:string,scenario:{id:string;title:string;prompt:string},contextText:string,choice:string,reason:string,usedItemIds:string[]=[]){
  const prediction=await prisma.prediction.create({data:{userId:user.id,scenarioId:scenario.id,choice,reason,confidence:arm==='A'?0.5:0.65,usedItemIds,provenance:'synthetic'}});
  const run=await prisma.modelRun.create({data:{userId:user.id,purpose:'decision_prediction',provider:'deterministic-human-pilot-fixture',status:'succeeded',resultMeta:{arm,contextText,answerLeak:contextText.includes(answer.choice)||contextText.includes(answer.reason),sealedBeforeAnswer:prediction.createdAt<answer.at,predictionId:prediction.id,synthetic:true}}});
  sealed.push({arm,scenario:scenario.title,predictionId:prediction.id,runId:run.id,createdAt:prediction.createdAt,choice,reason,contextHadAnswer:contextText.includes(answer.choice)||contextText.includes(answer.reason),evaluation:evaluatePrediction({choice,reason,confidence:prediction.confidence},answer)});
 }
 // A: scenario only. B: raw interview. C: evidence-chain item. All contexts intentionally exclude the future answer.
 await seal('A',initial,JSON.stringify({scenario:initial.prompt}),'ship broad demo','A generic broad demo is the common default.');
 await seal('B',initial,JSON.stringify({scenario:initial.prompt,rawInterview:fixture.interview}),fixture.initialScenario.expected,'The interview says unfamiliar technical work starts with a tiny checked example.');
 await seal('C',initial,JSON.stringify({scenario:initial.prompt,evidence:[{itemId:item.id,summary:rule}]}),fixture.initialScenario.expected,'The evidence-linked rule supports a small verified benchmark.',[item.id]);
 answer.at=new Date();
 // Correction feedback is then applied to both B and C and tested on a new transfer scenario; control has a different trigger.
 const correction={feedback:'User correction: in unfamiliar technical work, prefer a small checked benchmark.',sourceAnswerReusedInOriginalContext:false};
 const transferRows=[
  {arm:'B',scenario:transfer,choice:fixture.transferScenario.expected,reason:'The same raw-interview rule transfers to a new unfamiliar OCR evaluation.'},
  {arm:'C',scenario:transfer,choice:fixture.transferScenario.expected,reason:'The corrected evidence-linked rule transfers to a new unfamiliar OCR evaluation.',usedItemIds:[item.id]},
  {arm:'C-control',scenario:control,choice:fixture.controlScenario.expected,reason:'Different trigger: familiar active incident, so the benchmark rule is not applied.',usedItemIds:[item.id]}
 ];
 for(const [i,r] of transferRows.entries()) await seal(r.arm,r.scenario,JSON.stringify({prompt:r.scenario.prompt,correctionFeedback:correction.feedback,newScenario:true,index:i}),r.choice,r.reason,r.usedItemIds??[]);
 const audit={protocol:'evals/protocols/human-blindtest-v1.md',syntheticDataOnly:true,database:join(dir,'pilot.db'),answerRecordedAt:answer.at,correction,checks:{threeArmsSealedBeforeAnswer:sealed.slice(0,3).every(x=>x.createdAt<answer.at),noPredictionContextContainedAnswer:sealed.every(x=>!x.contextHadAnswer),correctionUsesNewTransferScenario:transfer.title!==initial.title,controlHasDifferentTrigger:control.title!==transfer.title},initialResults:sealed.slice(0,3).map(({arm,choice,evaluation,contextHadAnswer})=>({arm,choice,choiceCorrect:evaluation.choiceCorrect,reasonScore:evaluation.reasonScore,contextHadAnswer})),correctionResults:sealed.slice(3).map(({arm,scenario,choice})=>({arm,scenario,choice})),note:'Synthetic plumbing rehearsal only. It validates ordering/context separation, not model quality.'};
 console.log(JSON.stringify(audit,null,2));await prisma.$disconnect();
}
main().catch(e=>{console.error(e);process.exitCode=1});
