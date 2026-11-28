import { describe, expect, it } from 'vitest';
import { buildModelContext } from '../../src/lib/llm/context';

describe('model context privacy', () => {
  it('includes relevant low and medium summaries, never high sensitivity or raw history by default', () => {
    const context = buildModelContext({
      evidence: [
        { id: 'low', itemId: 'item-low', polarity: 'support', summary: 'Likes written plans', sensitivity: 'low' },
        { id: 'med', summary: 'Prefers a quiet workspace', sensitivity: 'medium' },
        { id: 'high', summary: 'Private medical detail', sensitivity: 'high' },
      ],
      messages: [{ role: 'user', content: 'FULL RAW PERSONAL CONVERSATION' }],
    });
    expect(context).toContain('Likes written plans');
    expect(context).toContain('item-low');
    expect(context).toContain('support');
    expect(context).toContain('Prefers a quiet workspace');
    expect(context).not.toContain('Private medical detail');
    expect(context).not.toContain('FULL RAW PERSONAL CONVERSATION');
  });

  it('can omit generic evidence ids while retaining cognitive item ids', () => {
    const context = buildModelContext({
      omitEvidenceIds: true,
      evidence: [{ id: 'evidence-secret-id', itemId: 'item-public-id', polarity: 'support', summary: 'Uses reversible tests', sensitivity: 'low' }],
    });
    expect(context).toContain('item-public-id');
    expect(context).toContain('Uses reversible tests');
    expect(context).not.toContain('evidence-secret-id');
  });
});
