import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const publicFixture = JSON.parse(readFileSync('evals/fixtures/learning-curve-public.fixture.json', 'utf8'));
const scoringFixture = JSON.parse(readFileSync('evals/fixtures/learning-curve-scoring.fixture.json', 'utf8'));
const v2PublicFixture = JSON.parse(readFileSync('evals/fixtures/learning-curve-v2-hard-public.fixture.json', 'utf8'));
const v2ScoringFixture = JSON.parse(readFileSync('evals/fixtures/learning-curve-v2-hard-scoring.fixture.json', 'utf8'));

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

describe('learning curve v2 harder fixture extension', () => {
  it('freezes 4 synthetic personas, 48 dialogue turns, and 32 harder question instances', () => {
    expect(v2PublicFixture.version).toBe('learning-curve-v2-hard');
    expect(v2ScoringFixture.version).toBe('learning-curve-v2-hard');
    expect(v2PublicFixture.personas).toHaveLength(4);
    expect(v2PublicFixture.personas.reduce((sum: number, persona: { dialogue: unknown[] }) => sum + persona.dialogue.length, 0)).toBe(48);
    expect(v2PublicFixture.questions).toHaveLength(32);
    expect(Object.keys(v2ScoringFixture.answers)).toHaveLength(32);
  });

  it('keeps every v2 scoring key aligned with a public question and valid option', () => {
    const questionIds = new Set(v2PublicFixture.questions.map((question: { id: string }) => question.id));
    expect(new Set(Object.keys(v2ScoringFixture.answers))).toEqual(questionIds);
    for (const question of v2PublicFixture.questions) {
      expect(question).not.toHaveProperty('expectedChoice');
      expect(question).not.toHaveProperty('expectedReason');
      expect(question.options).toContain(v2ScoringFixture.answers[question.id].expectedChoice);
      expect(new Set(question.options).size).toBe(question.options.length);
    }
  });

  it('covers harder transfer types and opposite answers within each reversal pair', () => {
    const types = new Set(v2PublicFixture.questions.map((question: { type: string }) => question.type));
    for (const type of ['compound-exception-full', 'compound-exception-partial', 'exception-precedence', 'late-reversal-transfer', 'interference-control', 'overcorrection-control', 'boundary-sparse-trigger', 'reversal']) expect(types.has(type)).toBe(true);
    const reversal = v2PublicFixture.questions.filter((question: { type: string }) => question.type === 'reversal');
    const byPair = new Map<string, string[]>();
    for (const question of reversal) {
      const list = byPair.get(question.pairId) ?? [];
      list.push(v2ScoringFixture.answers[question.id].expectedChoice);
      byPair.set(question.pairId, list);
    }
    expect(byPair.size).toBe(2);
    for (const answers of byPair.values()) expect(new Set(answers).size).toBe(2);
    const promptRowsByPair = new Map<string, Array<{ prompt: string; options: string[] }>>();
    for (const question of reversal) {
      const list = promptRowsByPair.get(question.pairId) ?? [];
      list.push({ prompt: question.prompt, options: question.options });
      promptRowsByPair.set(question.pairId, list);
    }
    for (const rows of promptRowsByPair.values()) {
      expect(rows).toHaveLength(2);
      expect(rows[0].prompt).toBe(rows[1].prompt);
      expect(rows[0].options).toEqual(rows[1].options);
    }
  });

  it('makes compound-full answers differ from primary while partial-exception controls retain primary', () => {
    for (const persona of v2PublicFixture.personas) {
      const full = v2PublicFixture.questions.find((question: { personaId: string; type: string }) => question.personaId === persona.id && question.type === 'compound-exception-full');
      const partial = v2PublicFixture.questions.find((question: { personaId: string; type: string }) => question.personaId === persona.id && question.type === 'compound-exception-partial');
      expect(full).toBeTruthy();
      expect(partial).toBeTruthy();
      expect(v2ScoringFixture.answers[full.id].expectedChoice).not.toBe(persona.rules.primary);
      expect(v2ScoringFixture.answers[partial.id].expectedChoice).toBe(persona.rules.primary);
    }
  });
});
