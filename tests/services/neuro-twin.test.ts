import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '../../src/lib/db/prisma';
import { exportUserData } from '../../src/lib/services/export';
import {
  answerBlindDuel,
  exportNeuroDossierMarkdown,
  getNeuroWorkspaceState,
  ingestPersonalCorpus,
  prepareBlindDuel,
  resetNeuroData,
  simulateTwinSandbox,
  submitCalibrationTrial,
} from '../../src/lib/services/neuro-twin';

describe('neuro-twin service end-to-end persistence and seal hygiene', () => {
  let userId: string;

  beforeAll(async () => {
    const user = await prisma.user.create({
      data: {
        email: `neuro-service-${Date.now()}@mindmirror.invalid`,
        name: 'Neuro Service Subject',
      },
    });
    userId = user.id;
  });

  afterAll(async () => {
    if (userId) await prisma.user.delete({ where: { id: userId } });
  });

  it('calibrates posteriors, ingests corpus, enforces pre-answer blind seal, and learns from duel corrections', async () => {
    // 1. Calibration trials including reversal paradigm
    const rla = await submitCalibrationTrial(userId, {
      stimulusId: 'rla-05',
      chosenKey: 'B',
      presentationMode: 'laboratory',
      rtMs: 2450,
      optionSwitches: 1,
      confidence: 0.9,
    });
    expect(rla.state.dossier.totalCalibrationTrials).toBe(1);

    const rev = await submitCalibrationTrial(userId, {
      stimulusId: 'rev-05',
      chosenKey: 'A',
      presentationMode: 'narrative',
      rtMs: 1620,
      optionSwitches: 0,
      confidence: 0.76,
    });
    expect(rev.rewardOutcome).toBe(0);
    expect(rev.reversalFeedbackZh).toContain('负预测误差');

    // 2. Corpus ingestion extracts 4D psycholinguistic vector and episodic traces
    const corpus = await ingestPersonalCorpus(userId, {
      title: '真实成本与验证准则',
      content:
        '结论：调用任何收费接口前，必须先报出模型、参数和准确费用，等确认后再提交。绝不接受黑箱假指标，优先选择完全可控可回滚的本地开源方案。',
      sourceLabel: 'manual_paste',
    });
    expect(corpus.sampleAnalysis.conclusionFirstIndex).toBeGreaterThan(60);
    expect(corpus.createdEpisodesCount).toBeGreaterThanOrEqual(1);

    // 3. Prepare sealed 3-way duel and verify zero pre-answer leakage
    const prepared = await prepareBlindDuel(userId, {
      templateId: 'duel-blackbox-api',
    });
    expect(prepared.duel.status).toBe('sealed');
    expect(prepared.duel.sealHash).toMatch(/^[a-f0-9]{64}$/);
    expect('twinChosenKey' in prepared.duel).toBe(false);
    expect('thoughtTrace' in prepared.duel).toBe(false);

    const midState = await getNeuroWorkspaceState(userId);
    expect(midState.activeSealedDuels).toHaveLength(1);
    expect('twinChosenKey' in midState.activeSealedDuels[0]!).toBe(false);

    const exported = await exportUserData(userId);
    expect(exported.twinDuelRounds).toHaveLength(0);

    // 4. Submit human answer and verify cryptographic seal + idiosyncratic win
    const revealed = await answerBlindDuel(userId, prepared.duel.id, {
      chosenKey: 'B',
      rtMs: 2310,
      optionSwitches: 0,
      confidence: 0.92,
      rationale: '黑箱不可控，锁定本地可审计方案。',
    });
    expect(revealed.sealVerified).toBe(true);
    expect(revealed.revealed.baseChosenKey).toBe('A');
    expect(revealed.revealed.twinChosenKey).toBe('B');
    expect(revealed.idiosyncraticWin).toBe(true);
    expect(revealed.state.dossier.twinFidelity.twinAccuracy).toBe(1);

    // 5. Open-box sandbox simulation on custom user dilemma
    const customSim = await simulateTwinSandbox(userId, {
      title: '自定义两难：全自动闭源黑箱托管 vs 本地透明可控方案',
      prompt: '是否将核心记忆库迁入闭源全自动云托管？',
      optionA: '迁入闭源黑箱全自动托管冲高上限',
      optionB: '保留本机透明可回滚可审计架构',
      timePressure: false,
    });
    expect(customSim.trace.stage3Valuation.twinChosenKey).toBe('B');

    const mdReport = await exportNeuroDossierMarkdown(userId);
    expect(mdReport.markdown).toContain('计算认知表型与数字孪生保真度分析报告');

    const afterReset = await resetNeuroData(userId, 'all_neuro');
    expect(afterReset.dossier.totalCalibrationTrials).toBe(0);
  });
});
