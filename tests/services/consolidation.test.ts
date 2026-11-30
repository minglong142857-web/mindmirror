import { afterEach, describe, expect, it } from 'vitest';
import { prisma } from '../../src/lib/db/prisma';
import { consolidateUserMemory } from '../../src/lib/services/consolidation';
import { prepareDecision } from '../../src/lib/services/decisions';
import { parseCanonicalRulePayload } from '../../core/consolidation';
import type { ModelProvider, ModelPurpose } from '../../src/lib/llm/types';
import type { Prisma } from '../../src/generated/prisma/client';

const createdUserIds: string[] = [];
afterEach(async () => {
  for (const userId of createdUserIds.splice(0)) await prisma.user.delete({ where: { id: userId } }).catch(() => undefined);
});

async function user() {
  const row = await prisma.user.create({ data: { email: `consolidation-${Date.now()}-${Math.random()}@example.invalid`, name: 'Consolidation Test' } });
  createdUserIds.push(row.id);
  return row;
}

function mergePlan(evidenceIds: string[], itemIds: string[]) {
  return {
    rules: [{
      canonicalItemId: '', ruleKey: 'unfamiliar-work-validation', statement: 'When unfamiliar technical work is present, prefer a small verified benchmark; a fixed public launch deadline activates the broad-demo exception.', primaryTrigger: 'unfamiliar technical work', primaryAction: 'use a small verified benchmark', primaryPolarity: 'positive', exceptions: [{ trigger: 'a fixed public launch deadline is present', action: 'ship the broad demo', polarity: 'positive', triggerConditions: [{ condition: 'a fixed public launch deadline', requiredState: 'present' }] }], boundary: 'The exception does not apply when the deadline condition is absent.', confidence: 0.82,
      evidence: evidenceIds.map((evidenceId) => ({ evidenceId, polarity: 'support', note: 'direct rule evidence' })), mergedItemIds: itemIds, supersededItemIds: [],
    }], notes: 'merged repeated rule fragments',
  };
}

describe('cross-round memory consolidation', () => {
  it('merges episodic fragments into one canonical rule with accumulated provenance', async () => {
    const owner = await user();
    const e1 = await prisma.evidence.create({ data: { userId: owner.id, quote: 'When work is unfamiliar I verify a small benchmark first.', sourceType: 'test', sensitivity: 'low' } });
    const e2 = await prisma.evidence.create({ data: { userId: owner.id, quote: 'A fixed public deadline is the exception: then I ship broad.', sourceType: 'test', sensitivity: 'low' } });
    const i1 = await prisma.cognitiveItem.create({ data: { userId: owner.id, title: 'Verifies unfamiliar work', description: 'episodic', category: 'decision', confidence: 0.5 } });
    const i2 = await prisma.cognitiveItem.create({ data: { userId: owner.id, title: 'Deadline exception', description: 'episodic', category: 'decision', confidence: 0.5 } });
    await prisma.cognitiveItemEvidence.create({ data: { userId: owner.id, cognitiveItemId: i1.id, evidenceId: e1.id, polarity: 'support' } });
    await prisma.cognitiveItemEvidence.create({ data: { userId: owner.id, cognitiveItemId: i2.id, evidenceId: e2.id, polarity: 'support' } });
    const provider: ModelProvider = { label: 'Consolidation test provider', async run<T>(purpose: ModelPurpose) { if (purpose !== 'consolidation') throw new Error('unexpected purpose'); return mergePlan([e1.id, e2.id], [i1.id, i2.id]) as T; } };

    const result = await consolidateUserMemory(owner.id, e2.id, { provider });
    expect(result).toMatchObject({ status: 'applied', rulesCreated: 1, itemsMerged: 2 });
    const canonical = await prisma.cognitiveItem.findFirstOrThrow({ where: { userId: owner.id, category: 'canonical_rule' }, include: { evidence: true } });
    expect(canonical.evidence.map((link) => link.evidenceId).sort()).toEqual([e1.id, e2.id].sort());
    expect(parseCanonicalRulePayload(canonical.canonicalRule)).toMatchObject({ primaryPolarity: 'positive', exceptions: [{ trigger: 'a fixed public launch deadline is present', polarity: 'positive', triggerConditions: [{ condition: 'a fixed public launch deadline', requiredState: 'present' }] }] });
    for (const fragmentId of [i1.id, i2.id]) {
      await expect(prisma.cognitiveItem.findUniqueOrThrow({ where: { id: fragmentId } })).resolves.toMatchObject({ status: 'superseded', supersededById: canonical.id });
    }
    await expect(prisma.modelRun.findFirstOrThrow({ where: { userId: owner.id, purpose: 'consolidation' } })).resolves.toMatchObject({ status: 'succeeded' });
  });

  it('supersedes a contradicted older fragment instead of letting equal-weight polarities coexist', async () => {
    const owner = await user();
    const oldEvidence = await prisma.evidence.create({ data: { userId: owner.id, quote: 'I usually ship broad demos.', sourceType: 'test', sensitivity: 'low' } });
    const correctionEvidence = await prisma.evidence.create({ data: { userId: owner.id, quote: 'That inference is wrong: under unfamiliar technical work I do not ship broad demos.', sourceType: 'test', sensitivity: 'low' } });
    const oldItem = await prisma.cognitiveItem.create({ data: { userId: owner.id, title: 'Always ships broad demos', description: 'overbroad initial interpretation', category: 'decision', confidence: 0.6 } });
    const correctionItem = await prisma.cognitiveItem.create({ data: { userId: owner.id, title: 'Does not ship broad demos for unfamiliar work', description: 'correction fragment', category: 'decision', confidence: 0.6 } });
    await prisma.cognitiveItemEvidence.create({ data: { userId: owner.id, cognitiveItemId: oldItem.id, evidenceId: oldEvidence.id, polarity: 'support' } });
    await prisma.cognitiveItemEvidence.create({ data: { userId: owner.id, cognitiveItemId: correctionItem.id, evidenceId: correctionEvidence.id, polarity: 'counter' } });
    const provider: ModelProvider = {
      label: 'Supersession test provider',
      async run<T>(purpose: ModelPurpose) {
        if (purpose !== 'consolidation') throw new Error('unexpected purpose');
        return { rules: [{ canonicalItemId: '', ruleKey: 'unfamiliar-work-demo', statement: 'When unfamiliar technical work is present, do not ship a broad demo.', primaryTrigger: 'unfamiliar technical work', primaryAction: 'ship a broad demo', primaryPolarity: 'negative', exceptions: [], boundary: 'The correction is limited to unfamiliar technical work.', confidence: 0.8, evidence: [{ evidenceId: oldEvidence.id, polarity: 'counter', note: 'earlier overbroad interpretation' }, { evidenceId: correctionEvidence.id, polarity: 'support', note: 'newer explicit correction' }], mergedItemIds: [correctionItem.id], supersededItemIds: [oldItem.id] }], notes: 'newer correction supersedes old polarity' } as T;
      },
    };

    await consolidateUserMemory(owner.id, correctionEvidence.id, { provider });
    const canonical = await prisma.cognitiveItem.findFirstOrThrow({ where: { userId: owner.id, category: 'canonical_rule' }, include: { evidence: true } });
    expect(parseCanonicalRulePayload(canonical.canonicalRule)?.primaryPolarity).toBe('negative');
    expect(canonical.evidence.find((link) => link.evidenceId === oldEvidence.id)?.polarity).toBe('counter');
    await expect(prisma.cognitiveItem.findUniqueOrThrow({ where: { id: oldItem.id } })).resolves.toMatchObject({ status: 'superseded', supersededById: canonical.id });
    await expect(prisma.cognitiveItem.count({ where: { userId: owner.id, status: { in: ['hypothesis', 'supported', 'confirmed', 'disputed'] }, title: 'Always ships broad demos' } })).resolves.toBe(0);
  });

  it('decision retrieval uses the consolidated canonical representation and excludes superseded fragments', async () => {
    const owner = await user();
    const evidence = await prisma.evidence.create({ data: { userId: owner.id, quote: 'When unfamiliar technical work is present, I verify a small benchmark first.', sourceType: 'test', sensitivity: 'low' } });
    const payload = { version: 1, ruleKey: 'unfamiliar-work-validation', statement: 'When unfamiliar technical work is present, prefer a small verified benchmark.', primaryTrigger: 'unfamiliar technical work', primaryAction: 'use a small verified benchmark', primaryPolarity: 'positive', exceptions: [{ trigger: 'a fixed public launch deadline is present', action: 'ship the broad demo', polarity: 'positive' }], exceptionActivation: 'Apply an exception only when every condition in its trigger is explicitly present in the scenario. If the exception trigger is absent, unstated, partial, or merely inferred, apply the primary rule instead.', boundary: 'Exception absent means primary rule.' };
    const canonical = await prisma.cognitiveItem.create({ data: { userId: owner.id, title: payload.statement, description: 'canonical', category: 'canonical_rule', status: 'supported', confidence: 0.8, canonicalRule: payload as Prisma.InputJsonValue } });
    await prisma.cognitiveItemEvidence.create({ data: { userId: owner.id, cognitiveItemId: canonical.id, evidenceId: evidence.id, polarity: 'support' } });
    const staleEvidence = await prisma.evidence.create({ data: { userId: owner.id, quote: 'STALE_UNBOUNDED_BROAD_RULE', sourceType: 'test', sensitivity: 'low' } });
    const stale = await prisma.cognitiveItem.create({ data: { userId: owner.id, title: 'STALE_UNBOUNDED_BROAD_RULE', description: 'superseded', category: 'decision', status: 'superseded', supersededById: canonical.id } });
    await prisma.cognitiveItemEvidence.create({ data: { userId: owner.id, cognitiveItemId: stale.id, evidenceId: staleEvidence.id, polarity: 'support' } });
    const noiseEvidence = await prisma.evidence.create({ data: { userId: owner.id, quote: 'ACTIVE_META_NOISE_FRAGMENT', sourceType: 'test', sensitivity: 'low' } });
    const noise = await prisma.cognitiveItem.create({ data: { userId: owner.id, title: 'ACTIVE_META_NOISE_FRAGMENT', description: 'meta noise', category: 'epistemic-procedure', status: 'hypothesis' } });
    await prisma.cognitiveItemEvidence.create({ data: { userId: owner.id, cognitiveItemId: noise.id, evidenceId: noiseEvidence.id, polarity: 'support' } });
    const scenario = await prisma.decisionScenario.create({ data: { userId: owner.id, title: 'Choose', prompt: 'Unfamiliar technical work is present; no deadline is mentioned.', options: ['small verified benchmark', 'broad demo'], contextTags: [] } });
    let sent = '';
    const spy: ModelProvider = { label: 'Decision context spy', async run<T>(_purpose: ModelPurpose, input: unknown) { sent = JSON.stringify(input); return { applicableRule: payload.statement, triggerConditions: 'unfamiliar technical work', ruleItemId: canonical.id, predictedChoice: 'small verified benchmark', predictedReason: 'primary rule applies', confidence: 0.8, usedItemIds: [canonical.id], uncertaintyNote: '' } as T; } };
    await prepareDecision(owner.id, scenario.id, { provider: spy });
    expect(sent).toContain('CANONICAL CONDITIONAL RULE');
    expect(sent).toContain('EXCEPTION ACTIVATION GATE');
    expect(sent).toContain('If the exception trigger is absent, unstated, partial, or merely inferred');
    expect(sent).not.toContain('STALE_UNBOUNDED_BROAD_RULE');
    expect(sent).not.toContain('ACTIVE_META_NOISE_FRAGMENT');
    expect(sent).toContain('EVIDENCE PROVENANCE');
    expect(sent).toContain('KEY EVIDENCE EXCERPT 1 [support]: When unfamiliar technical work is present, I verify a small benchmark first.');
    expect(sent).toContain('EVIDENCE EXCERPT ROLE');
  });
});
