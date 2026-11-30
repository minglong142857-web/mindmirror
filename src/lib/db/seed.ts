import 'dotenv/config';
import { prisma } from './prisma';
import { evaluatePrediction } from '../domain/decisions';
import {
  DUEL_SCENARIO_BANK,
  STIMULUS_BY_ID,
  compileNeuroCognitiveDossier,
  createPredictionSealHash,
  simulateFiveStageTwinDecision,
} from '../../../core/neuro-cognition';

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

  const seedTrials = [
    { id: 'seed-neuro-trial-1', stimulusId: 'rla-01', paradigm: 'risk_loss_ambiguity', chosenKey: 'B', rtMs: 2650, optionSwitches: 0, confidence: 0.86, rewardOutcome: null, timePressure: false },
    { id: 'seed-neuro-trial-2', stimulusId: 'rla-02', paradigm: 'risk_loss_ambiguity', chosenKey: 'B', rtMs: 3420, optionSwitches: 1, confidence: 0.78, rewardOutcome: null, timePressure: false },
    { id: 'seed-neuro-trial-3', stimulusId: 'rla-05', paradigm: 'risk_loss_ambiguity', chosenKey: 'B', rtMs: 2180, optionSwitches: 0, confidence: 0.92, rewardOutcome: null, timePressure: false },
    { id: 'seed-neuro-trial-4', stimulusId: 'itc-01', paradigm: 'intertemporal_control', chosenKey: 'A', rtMs: 2890, optionSwitches: 1, confidence: 0.81, rewardOutcome: null, timePressure: false },
    { id: 'seed-neuro-trial-5', stimulusId: 'itc-03', paradigm: 'intertemporal_control', chosenKey: 'A', rtMs: 1960, optionSwitches: 0, confidence: 0.94, rewardOutcome: null, timePressure: false },
    { id: 'seed-neuro-trial-6', stimulusId: 'dsc-01', paradigm: 'dual_system_conflict', chosenKey: 'A', rtMs: 4450, optionSwitches: 2, confidence: 0.79, rewardOutcome: null, timePressure: true },
    { id: 'seed-neuro-trial-7', stimulusId: 'rev-01', paradigm: 'reversal_volatility', chosenKey: 'A', rtMs: 1380, optionSwitches: 0, confidence: 0.70, rewardOutcome: 1, timePressure: false },
    { id: 'seed-neuro-trial-8', stimulusId: 'rev-03', paradigm: 'reversal_volatility', chosenKey: 'A', rtMs: 1510, optionSwitches: 0, confidence: 0.76, rewardOutcome: 0, timePressure: false },
    { id: 'seed-neuro-trial-9', stimulusId: 'rev-05', paradigm: 'reversal_volatility', chosenKey: 'A', rtMs: 1460, optionSwitches: 0, confidence: 0.75, rewardOutcome: 0, timePressure: false },
    { id: 'seed-neuro-trial-10', stimulusId: 'rev-06', paradigm: 'reversal_volatility', chosenKey: 'B', rtMs: 2140, optionSwitches: 1, confidence: 0.74, rewardOutcome: 1, timePressure: false },
  ];
  for (const row of seedTrials) {
    await prisma.calibrationTrial.upsert({
      where: { id: row.id },
      update: {},
      create: { ...row, userId: user.id, provenance: 'seed' },
    });
  }

  const seedCorpus = [
    {
      id: 'seed-corpus-1',
      title: '演示语料：研发与费用门控原则',
      content: '先说结论：调用任何外部计费接口前必须先报出模型、参数与准确预算，等明确确认后再执行。拒绝不可审计的黑箱指标，负结果原样保留，不要用套话粉饰。',
      sourceLabel: 'seed_demo',
    },
    {
      id: 'seed-corpus-2',
      title: '演示语料：架构可逆性与验证观',
      content: '直接给判断：如果两个方案账面差距不大，优先选随时可回滚、每一步权重透明的本地架构；未经验算的宣称一律按待验证假设处理。',
      sourceLabel: 'seed_demo',
    },
  ];
  for (const row of seedCorpus) {
    await prisma.corpusSample.upsert({
      where: { id: row.id },
      update: {},
      create: { ...row, userId: user.id, sensitivity: 'low', provenance: 'seed' },
    });
  }

  const seedEpisodes = [
    {
      id: 'seed-episode-1',
      title: '演示判例：拒绝黑箱高分接口，坚持本地可审计方案',
      context: '关键评测演示前夕在闭源黑箱 API 与本地开源透明方案之间拍板',
      chosenAction: '选用本地可审计开源方案，锁死控制权与可复现证据链',
      rejectedAlternative: '接入计费与边界不透明的闭源高分接口',
      outcomeValence: 1.0,
      rationale: '黑箱失败时无法定位根因，控制权与透明边界高于表面样张分差。',
      tags: ['控制权', '证据门槛', '模糊厌恶'],
      sourceType: 'seed',
    },
    {
      id: 'seed-episode-2',
      title: '演示判例：夜间批处理设置精确费用硬门控',
      context: '无人值守长任务执行策略选择',
      chosenAction: '设死精确费用硬门控，超限立即暂停等待人工确认',
      rejectedAlternative: '放权自动重试扩预算抢时间',
      outcomeValence: 1.0,
      rationale: '未确认自动扣费触碰风险底线，宁可延迟半天也不接受失控尾风险。',
      tags: ['成本与风险边界', '损失防御'],
      sourceType: 'seed',
    },
  ];
  for (const ep of seedEpisodes) {
    await prisma.episodicCase.upsert({
      where: { id: ep.id },
      update: {},
      create: { ...ep, userId: user.id, provenance: 'seed' },
    });
  }

  const seedDossier = compileNeuroCognitiveDossier({
    trials: seedTrials.map((t) => ({ ...t, paradigm: t.paradigm as 'risk_loss_ambiguity', chosenKey: t.chosenKey as 'A' | 'B' })),
    stimulusById: STIMULUS_BY_ID,
    corpusSamples: seedCorpus.map((c) => c.content),
    episodicCases: seedEpisodes.map((e) => ({ ...e, sourceType: 'seed' as const })),
    duels: [],
  });

  const seedDuelTemplates = [
    { duelId: 'seed-duel-1', tpl: DUEL_SCENARIO_BANK[0], humanChoice: 'B' as const, humanRtMs: 2480, humanConf: 0.91, humanSwitches: 0, note: '演示样本：黑箱不可控，必须选本地可审计方案。' },
    { duelId: 'seed-duel-2', tpl: DUEL_SCENARIO_BANK[1], humanChoice: 'B' as const, humanRtMs: 2210, humanConf: 0.95, humanSwitches: 0, note: '演示样本：未经确认绝不允许自动扩充计费预算。' },
  ];
  for (const item of seedDuelTemplates) {
    const trace = simulateFiveStageTwinDecision({
      title: item.tpl.title,
      prompt: item.tpl.prompt,
      options: item.tpl.options,
      latent: seedDossier.latent,
      episodicCases: seedEpisodes.map((e) => ({ ...e, sourceType: 'seed' as const })),
      calibrationSampleCount: seedTrials.length,
    });
    const sealedIso = '2026-11-28T09:00:00.000Z';
    const sealHash = createPredictionSealHash({
      duelId: item.duelId,
      twinChosenKey: trace.stage3Valuation.twinChosenKey,
      baseChosenKey: trace.stage3Valuation.baseChosenKey,
      twinConfidence: trace.stage4ConflictGate.calibratedConfidence,
      predictedRtMs: trace.stage4ConflictGate.predictedRtMs,
      sealedAtIso: sealedIso,
    });
    const baseConf = Math.max(trace.stage3Valuation.baseProbA, trace.stage3Valuation.baseProbB);
    await prisma.twinDuelRound.upsert({
      where: { id: item.duelId },
      update: {},
      create: {
        id: item.duelId,
        userId: user.id,
        templateId: item.tpl.id,
        title: item.tpl.title,
        category: item.tpl.category,
        prompt: item.tpl.prompt,
        optionsJson: JSON.parse(JSON.stringify(item.tpl.options)),
        sealHash,
        sealedAt: new Date(sealedIso),
        twinChosenKey: trace.stage3Valuation.twinChosenKey,
        baseChosenKey: trace.stage3Valuation.baseChosenKey,
        twinConfidence: trace.stage4ConflictGate.calibratedConfidence,
        baseConfidence: baseConf,
        predictedRtMs: trace.stage4ConflictGate.predictedRtMs,
        conflictEntropy: trace.stage4ConflictGate.conflictEntropyBits,
        thoughtTraceJson: JSON.parse(JSON.stringify(trace)),
        status: 'revealed',
        humanChosenKey: item.humanChoice,
        humanRtMs: item.humanRtMs,
        humanOptionSwitches: item.humanSwitches,
        humanConfidence: item.humanConf,
        humanRationale: item.note,
        provenance: 'seed',
        revealedAt: new Date('2026-11-28T09:01:00.000Z'),
      },
    });
  }

  console.info('Seeded fictional MindMirror demo data (idempotent).');
}

main().catch((error: unknown) => { console.error(error); process.exitCode = 1; }).finally(async () => prisma.$disconnect());
