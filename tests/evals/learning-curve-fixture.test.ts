import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const publicFixture = JSON.parse(readFileSync('evals/fixtures/learning-curve-public.fixture.json', 'utf8'));
const scoringFixture = JSON.parse(readFileSync('evals/fixtures/learning-curve-scoring.fixture.json', 'utf8'));

describe('learning curve fixture', () => {
  it('freezes 8 synthetic personas, 96 dialogue turns, and 48 question instances', () => {
    expect(publicFixture.personas).toHaveLength(8);
    expect(publicFixture.personas.reduce((sum: number, persona: { dialogue: unknown[] }) => sum + persona.dialogue.length, 0)).toBe(96);
    expect(publicFixture.questions).toHaveLength(48);
    expect(Object.keys(scoringFixture.answers)).toHaveLength(48);
  });

  it('keeps expected answers out of public question objects', () => {
    for (const question of publicFixture.questions) {
      expect(question).not.toHaveProperty('expectedChoice');
      expect(question).not.toHaveProperty('expectedReason');
      expect(scoringFixture.answers[question.id].expectedChoice).toBeTruthy();
      expect(question.options).toContain(scoringFixture.answers[question.id].expectedChoice);
    }
  });

  it('includes reversal, exception, correction transfer, and overcorrection control coverage', () => {
    const types = new Set(publicFixture.questions.map((question: { type: string }) => question.type));
    for (const type of ['reversal', 'exception', 'correction-transfer', 'overcorrection-control']) expect(types.has(type)).toBe(true);
    expect(new Set(publicFixture.questions.filter((question: { type: string }) => question.type === 'reversal').map((question: { pairId?: string }) => question.pairId)).size).toBe(4);
  });

  it('keeps persona dialogue aligned with the primary rule and reversal answers opposite', () => {
    for (const persona of publicFixture.personas) {
      expect(persona.dialogue[1].text).toContain(persona.rules.primary);
      expect(persona.dialogue.map((turn: { text: string }) => turn.text).join('\n')).not.toContain('narrower evidence-backed path before making broader claims');
    }
    const reversal = publicFixture.questions.filter((question: { type: string }) => question.type === 'reversal');
    const byPair = new Map<string, string[]>();
    for (const question of reversal) {
      const list = byPair.get(question.pairId) ?? [];
      list.push(scoringFixture.answers[question.id].expectedChoice);
      byPair.set(question.pairId, list);
    }
    for (const answers of byPair.values()) expect(new Set(answers).size).toBe(2);
  });
});
