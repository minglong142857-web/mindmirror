import 'dotenv/config';
import { prisma } from './prisma';
import { evaluatePrediction } from '../domain/decisions';

const demoEmail = 'demo@mindmirror.invalid';
const demo = {
  evidenceSupport: 'seed-evidence-support',
  evidenceConflict: 'seed-evidence-conflict',
  evidenceInterview: 'seed-evidence-interview',
  evidenceShadow: 'seed-evidence-shadow',
  cognitionSupported: 'seed-cognition-supported',
  cognitionDisputed: 'seed-cognition-disputed',
  scenarioEvaluated: 'seed-scenario-evaluated',
  scenarioPending: 'seed-scenario-pending',
  scenarioThird: 'seed-scenario-third',
  prediction: 'seed-prediction-evaluated',
  sample: 'seed-decision-sample',
  evaluation: 'seed-prediction-evaluation',
  shadowTask: 'seed-shadow-completed',
};

async function main() {
  const user = await prisma.user.upsert({
    where: { email: demoEmail },
    update: {},
    create: { email: demoEmail, name: 'Mira Example (fictional demo)' },
  });

  const evidence = [
    { id: demo.evidenceSupport, quote: '在两次紧急需求中，我先确认影响范围，再拆分交付。', sourceType: 'seed', sourceId: 'fictional-demo', kind: 'observation', sensitivity: 'low' },
    { id: demo.evidenceConflict, quote: '一次熟悉的故障场景里，我没有等待确认，而是直接开始修复。', sourceType: 'seed', sourceId: 'fictional-demo', kind: 'counter', sensitivity: 'low' },
    { id: demo.evidenceInterview, quote: '这是虚构示例：面对不确定任务，我会先写下已知与未知。', sourceType: 'seed', sourceId: 'fictional-demo', kind: 'observation', sensitivity: 'low' },
    { id: demo.evidenceShadow, quote: '这是虚构示例影子任务中记录的编辑理由。', sourceType: 'seed', sourceId: 'fictional-demo', kind: 'shadow_edit', sensitivity: 'low' },
  ];
  for (const row of evidence) await prisma.evidence.upsert({ where: { id: row.id }, update: {}, create: { ...row, userId: user.id } });

  const items = [
    { id: demo.cognitionSupported, title: '紧急协作时倾向先界定影响', description: '在不确定需求里，通常会先确认影响面，再拆分可交付内容。', category: '决策习惯', scope: '紧急协作', status: 'disputed', confidence: 0.62 },
    { id: demo.cognitionDisputed, title: '倾向先区分已知与未知', description: '面对信息不完整的任务，常会先记录已知条件和待确认点。', category: '工作方法', scope: '任务启动', status: 'supported', confidence: 0.68 },
  ];
  for (const item of items) await prisma.cognitiveItem.upsert({ where: { id: item.id }, update: {}, create: { ...item, userId: user.id } });
  const links = [
    { cognitiveItemId: demo.cognitionSupported, evidenceId: demo.evidenceSupport, polarity: 'support', note: '两个紧急协作案例出现相同顺序。' },
    { cognitiveItemId: demo.cognitionSupported, evidenceId: demo.evidenceConflict, polarity: 'counter', note: '熟悉场景中曾直接执行，说明范围有限。' },
    { cognitiveItemId: demo.cognitionDisputed, evidenceId: demo.evidenceInterview, polarity: 'support', note: '访谈中的虚构自述。' },
  ];
  for (const link of links) await prisma.cognitiveItemEvidence.upsert({ where: { cognitiveItemId_evidenceId: { cognitiveItemId: link.cognitiveItemId, evidenceId: link.evidenceId } }, update: {}, create: { ...link, userId: user.id } });

  const scenarios = [
    { id: demo.scenarioEvaluated, title: '紧急需求的第一步（已完成示例）', prompt: '团队收到影响范围不明的紧急需求，你最可能先做什么？', options: ['先确认影响和约束', '立刻着手实现'], contextTags: ['fictional', 'collaboration'], provenance: 'seed', status: 'evaluated' },
    { id: demo.scenarioPending, title: '信息不完整时如何启动', prompt: '一个新任务资料不齐，但今天需要给出推进方案，你会怎么做？', options: ['列出已知与未知并确认', '先按经验写完整方案'], contextTags: ['fictional', 'planning'], provenance: 'seed', status: 'ready' },
    { id: demo.scenarioThird, title: '意见分歧后的推进方式', prompt: '评审中出现两种可行方案且时间有限，你倾向怎样处理？', options: ['对齐决策标准后快速选择', '先各自补齐方案再讨论'], contextTags: ['fictional', 'review'], provenance: 'seed', status: 'ready' },
  ];
  for (const scenario of scenarios) await prisma.decisionScenario.upsert({ where: { id: scenario.id }, update: { provenance: 'seed' }, create: { ...scenario, userId: user.id } });

  await prisma.$transaction(async (tx) => {
    const prediction = await tx.prediction.upsert({ where: { id: demo.prediction }, create: { id: demo.prediction, userId: user.id, scenarioId: demo.scenarioEvaluated, choice: '先确认影响和约束', reason: '虚构演示预测：过往样例中会先界定影响范围。', confidence: 0.72, usedItemIds: [demo.cognitionSupported], provenance: 'seed' }, update: { usedItemIds: [demo.cognitionSupported], provenance: 'seed' } });
    const sample = await tx.decisionSample.upsert({ where: { id: demo.sample }, update: {}, create: { id: demo.sample, userId: user.id, scenarioId: demo.scenarioEvaluated, predictionId: demo.prediction, actualChoice: '先确认影响和约束', actualReason: '先确认影响范围与交付约束。' } });
    const scores = evaluatePrediction(prediction, { choice: sample.actualChoice, reason: sample.actualReason });
    await tx.predictionEvaluation.upsert({ where: { id: demo.evaluation }, update: scores, create: { id: demo.evaluation, userId: user.id, predictionId: prediction.id, decisionSampleId: sample.id, ...scores, details: { fictionalSeed: true } } });
  });

  await prisma.shadowTask.upsert({ where: { id: demo.shadowTask }, update: {}, create: { id: demo.shadowTask, userId: user.id, title: '虚构示例：项目周报开场', prompt: '为团队周报写一段简短开场。', draft: '本周有一些进度，下面介绍具体内容。', finalText: '本周完成接口联调，并确认了两项待跟进风险。', feedback: '补上具体成果和后续关注点。', selfRating: 4, status: 'completed', completedAt: new Date('2026-11-27T10:00:00.000Z') } });

  console.info('Seeded fictional MindMirror demo data (idempotent).');
}

main().catch((error: unknown) => { console.error(error); process.exitCode = 1; }).finally(async () => prisma.$disconnect());
