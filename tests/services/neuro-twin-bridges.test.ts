import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '../../src/lib/db/prisma';
import {
  answerBlindDuel,
  getNeuroWorkspaceState,
  loadCanonicalRuleSummaries,
  mapCustomScenarioOptions,
  prepareBlindDuel,
} from '../../src/lib/services/neuro-twin';
import { exportUserData } from '../../src/lib/services/export';
import { inferOptionSpecFromText } from '../../core/neuro-cognition';
import type { ModelProvider } from '../../src/lib/llm/types';

describe('Bridge 1: LLM neuroeconomic option mapping with deterministic fallback', () => {
  const prompt = '是否把核心记忆库迁移到外部托管服务？';
  const optionA = '立即迁移到全自动黑箱托管追求高上限';
  const optionB = '保留本地可审计可回滚的开源架构';

  it('falls back to the heuristic mapping when no provider is configured', async () => {
    // Test environment has no OPENAI_API_KEY/OPENAI_MODEL loaded, so no real provider exists.
    const result = await mapCustomScenarioOptions(prompt, optionA, optionB);
    expect(result.mappingSource).toBe('heuristic');
    expect(result.options[0]).toEqual(inferOptionSpecFromText('A', optionA, prompt));
    expect(result.options[1]).toEqual(inferOptionSpecFromText('B', optionB, prompt));
  });

  it('falls back silently when the provider throws or returns invalid output', async () => {
    const failingProvider: ModelProvider = {
      label: 'Failing test provider',
      async run() { throw new Error('network down'); },
    };
    const result = await mapCustomScenarioOptions(prompt, optionA, optionB, { provider: failingProvider });
    expect(result.mappingSource).toBe('heuristic');
    expect(result.options[0]).toEqual(inferOptionSpecFromText('A', optionA, prompt));

    const invalidProvider: ModelProvider = {
      label: 'Invalid output provider',
      async run() { return { optionA: { gain: 'not-a-number' } } as never; },
    };
    const invalidResult = await mapCustomScenarioOptions(prompt, optionA, optionB, { provider: invalidProvider });
    expect(invalidResult.mappingSource).toBe('heuristic');
  });

  it('uses LLM coordinates and marks provenance when the provider succeeds', async () => {
    const llmProvider: ModelProvider = {
      label: 'Test LLM provider',
      async run() {
        return {
          optionA: { gain: 2.4, probGain: 0.55, loss: 1.3, probLoss: 0.45, ambiguity: 0.9, delayDays: 0, reversibility: 0.15, sys1Cue: 0.6 },
          optionB: { gain: 1.4, probGain: 0.9, loss: 0.1, probLoss: 0.05, ambiguity: 0.05, delayDays: 14, reversibility: 0.95, sys1Cue: -0.2 },
        } as never;
      },
    };
    const result = await mapCustomScenarioOptions(prompt, optionA, optionB, { provider: llmProvider });
    expect(result.mappingSource).toBe('llm');
    expect(result.options[0].ambiguity).toBe(0.9);
    expect(result.options[0].delayDays).toBe(0);
    expect(result.options[1].reversibility).toBe(0.95);
    expect(result.options[0].labelNarrative).toBe(optionA);
    expect(result.options[1].labelNarrative).toBe(optionB);
  });
});

describe('Bridge 2/3 service integration: canonical summaries, seal hygiene, correction loop, corpus inclusion', () => {
  let userId: string;

  beforeAll(async () => {
    const user = await prisma.user.create({
      data: {
        email: `neuro-bridges-${Date.now()}@mindmirror.invalid`,
        name: 'Neuro Bridge Subject',
      },
    });
    userId = user.id;
  });

  afterAll(async () => {
    if (userId) await prisma.user.delete({ where: { id: userId } });
  });

  it('loads canonical rule summaries with payload fields and evidence quotes, excluding superseded/rejected items', async () => {
    const canonicalPayload = {
      version: 1,
      ruleKey: 'compliance-benchmark-first',
      statement: '合规敏感客户场景先出示验证过的基准数据',
      primaryTrigger: '合规敏感的客户',
      primaryAction: '先出示验证过的基准数据',
      primaryPolarity: 'positive',
      exceptions: [{ trigger: '硬性公开截止日期', action: '跳过基准直接演示', polarity: 'positive', triggerConditions: [{ condition: '固定的公开上线截止日期', requiredState: 'present' }] }],
      exceptionActivation: 'test',
      boundary: 'none',
    };
    const evidence = await prisma.evidence.create({
      data: { userId, quote: '合规客户先看验证过的基准，这是我一直的坚持。', sourceType: 'interview', sensitivity: 'low', kind: 'observation' },
    });
    const item = await prisma.cognitiveItem.create({
      data: {
        userId,
        title: '合规敏感客户必须先看验证过的基准',
        description: 'canonical rule',
        category: 'canonical_rule',
        status: 'supported',
        confidence: 0.7,
        canonicalRule: JSON.parse(JSON.stringify(canonicalPayload)),
      },
    });
    await prisma.cognitiveItemEvidence.create({
      data: { userId, cognitiveItemId: item.id, evidenceId: evidence.id, polarity: 'support', note: 'test' },
    });
    const rejectedItem = await prisma.cognitiveItem.create({
      data: {
        userId,
        title: '已被否认的规则',
        description: 'rejected canonical rule',
        category: 'canonical_rule',
        status: 'rejected',
        canonicalRule: JSON.parse(JSON.stringify(canonicalPayload)),
      },
    });
    const supersededItem = await prisma.cognitiveItem.create({
      data: {
        userId,
        title: '已被取代的规则',
        description: 'superseded canonical rule',
        category: 'canonical_rule',
        status: 'superseded',
        supersededById: item.id,
        canonicalRule: JSON.parse(JSON.stringify(canonicalPayload)),
      },
    });

    const summaries = await loadCanonicalRuleSummaries(userId);
    expect(summaries).toHaveLength(1);
    expect(summaries[0]).toMatchObject({
      id: item.id,
      primaryTrigger: '合规敏感的客户',
      primaryAction: '先出示验证过的基准数据',
      primaryPolarity: 'positive',
    });
    expect(summaries[0]!.exceptions[0]).toMatchObject({ trigger: '硬性公开截止日期' });
    expect(summaries[0]!.exceptions[0]!.triggerConditions[0]).toMatchObject({ requiredState: 'present' });
    expect(summaries[0]!.evidenceQuotes[0]).toContain('合规客户先看验证过的基准');
    expect(summaries.map((row) => row.id)).not.toContain(rejectedItem.id);
    expect(summaries.map((row) => row.id)).not.toContain(supersededItem.id);
  });

  it('injects matched canonical rules into sandbox/duel traces without leaking sealed state', async () => {
    // Scenario evoking the rule trigger: the duel trace should embed the canonical match.
    const prepared = await prepareBlindDuel(userId, {
      title: '机构客户采购评审',
      prompt: '一家合规敏感的机构客户要求采购前审查，你需要决定技术演示策略。',
      optionA: '采用全新实验性架构重写核心模块冲高上限',
      optionB: '先出示验证过的基准数据再做小步验证迭代',
      timePressure: false,
    });
    expect(prepared.duel.status).toBe('sealed');

    // Seal hygiene regression: no pre-answer leakage in the returned duel object,
    // the workspace state export, or the user data export.
    const serializedDuel = JSON.stringify(prepared.duel);
    expect(serializedDuel).not.toContain('twinChosenKey');
    expect(serializedDuel).not.toContain('baseChosenKey');
    expect(serializedDuel).not.toContain('thoughtTrace');

    const state = await getNeuroWorkspaceState(userId);
    const sealedRows = state.activeSealedDuels;
    expect(sealedRows.length).toBeGreaterThanOrEqual(1);
    const serializedSealed = JSON.stringify(sealedRows);
    expect(serializedSealed).not.toContain('twinChosenKey');
    expect(serializedSealed).not.toContain('baseChosenKey');
    expect(serializedSealed).not.toContain('thoughtTrace');

    const exported = await exportUserData(userId);
    expect(exported.twinDuelRounds.filter((row) => row.id === prepared.duel.id)).toHaveLength(0);

    // The persisted (server-side only) trace DOES carry the canonical rule layer.
    const storedRow = await prisma.twinDuelRound.findUniqueOrThrow({ where: { id: prepared.duel.id } });
    const storedTrace = storedRow.thoughtTraceJson as {
      stage1Hippocampal: { matchedCanonicalRules?: Array<{ ruleId: string; title: string }> };
      stage3Valuation: { drivingSource?: string };
      optionMappingSource?: string;
    };
    expect(storedTrace.stage1Hippocampal.matchedCanonicalRules?.length).toBeGreaterThanOrEqual(1);
    expect(storedTrace.stage1Hippocampal.matchedCanonicalRules![0]!.title).toContain('合规敏感客户');
    expect(storedTrace.stage3Valuation.drivingSource).toBeDefined();
    // Offline test environment: heuristic fallback provenance must be recorded.
    expect(storedTrace.optionMappingSource).toBe('heuristic');

    // Answer AGAINST the twin with a rationale: correction loop must create counter Evidence.
    const twinKey = storedRow.twinChosenKey as 'A' | 'B';
    const humanKey = twinKey === 'A' ? 'B' : 'A';
    const rationale = '我必须先看到可验证的基准数据，黑箱演示一律不接受。';
    const revealed = await answerBlindDuel(userId, prepared.duel.id, {
      chosenKey: humanKey,
      rtMs: 2600,
      optionSwitches: 1,
      confidence: 0.88,
      rationale,
    });
    expect(revealed.twinHit).toBe(false);
    expect(revealed.sealVerified).toBe(true);

    const correctionEvidence = await prisma.evidence.findFirst({
      where: { userId, sourceType: 'decision', kind: 'counter', sourceId: prepared.duel.id },
    });
    expect(correctionEvidence).toBeTruthy();
    expect(correctionEvidence!.quote).toContain('数字孪生盲测纠偏');
    expect(correctionEvidence!.quote).toContain(rationale);
    expect(correctionEvidence!.sensitivity).toBe('low');

    // Post-reveal, the exported duel is visible with the full trace including canonical layer.
    const exportedAfter = await exportUserData(userId);
    const revealedRow = exportedAfter.twinDuelRounds.find((row) => row.id === prepared.duel.id);
    expect(revealedRow).toBeTruthy();
  });

  it('includes low/medium-sensitivity interview rounds in the psycholinguistic corpus but never high-sensitivity rounds', async () => {
    const isolated = await prisma.user.create({
      data: { email: `neuro-corpus-${Date.now()}@mindmirror.invalid`, name: 'Corpus Bridge Subject' },
    });
    try {
      const before = await getNeuroWorkspaceState(isolated.id);
      expect(before.dossier.corpusSampleCount).toBe(0);

      const lowMarker = '低敏访谈：我习惯先验证数据再做决定，这是我的一贯风格。';
      const highMarker = '高敏访谈：极度私密内容绝不外泄。';
      await prisma.evidence.create({
        data: { userId: isolated.id, quote: lowMarker, sourceType: 'interview', sensitivity: 'low', kind: 'observation' },
      });
      await prisma.evidence.create({
        data: { userId: isolated.id, quote: highMarker, sourceType: 'interview', sensitivity: 'high', kind: 'observation' },
      });
      // Non-interview source types must not enter the interview corpus bridge.
      await prisma.evidence.create({
        data: { userId: isolated.id, quote: '其他来源记录不该混访谈语料桥接口径。', sourceType: 'shadow', sensitivity: 'low', kind: 'observation' },
      });

      const after = await getNeuroWorkspaceState(isolated.id);
      expect(after.dossier.corpusSampleCount).toBe(1);

      // Exact-duplicate corpus imports must not double count.
      await prisma.corpusSample.create({
        data: { userId: isolated.id, title: '重复导入', content: lowMarker, sourceLabel: 'manual_paste', provenance: 'human' },
      });
      const deduped = await getNeuroWorkspaceState(isolated.id);
      expect(deduped.dossier.corpusSampleCount).toBe(1);

      // A distinct corpus import does count additionally.
      await prisma.corpusSample.create({
        data: { userId: isolated.id, title: '独立语料', content: '独立语料：结论先行，直接给重点不要绕弯。', sourceLabel: 'manual_paste', provenance: 'human' },
      });
      const finalState = await getNeuroWorkspaceState(isolated.id);
      expect(finalState.dossier.corpusSampleCount).toBe(2);
    } finally {
      await prisma.user.delete({ where: { id: isolated.id } });
    }
  });
});
