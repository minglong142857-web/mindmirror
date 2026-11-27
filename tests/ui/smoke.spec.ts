import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { DecisionLab } from '../../src/components/workflows';

describe('decision lab blind state', () => {
  it('renders the scenario but no prediction content before answer submission', () => {
    const markup = renderToStaticMarkup(createElement(DecisionLab, {
      scenarios: [{ id: 'scenario-1', title: '协作安排', prompt: '团队收到紧急需求时，你会如何处理？', options: ['先确认影响', '立即开始执行'] }],
    }));
    expect(markup).toContain('团队收到紧急需求');
    expect(markup).toContain('开始盲测');
    expect(markup).not.toMatch(/predictedChoice|predictedReason|预测选择|预测理由|预测把握/);
  });
});
