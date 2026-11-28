import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import Database from 'better-sqlite3';

test('records evidence and denial, evaluates a sealed decision, saves a revision and exports it', async ({ page, request }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => { if (message.type() === 'error') errors.push(`${message.location().url}: ${message.text()}`); });

  for (const [path, heading] of Object.entries({
    '/': '今天，先验证一个假设',
    '/interview': '访谈与证据',
    '/cognition': '认知档案',
    '/decisions': '先作答，再揭晓',
    '/shadow': '影子任务',
    '/memory': '记忆审计',
    '/metrics': '研究指标',
  })) {
    expect((await page.goto(path))?.status()).toBe(200);
    await expect(page.getByRole('heading', { name: heading, exact: true })).toBeVisible();
    await expect(page.locator('.provider-chip')).toHaveText('Mock · 本机演示');
  }

  const quote = '端到端虚构记录：我先确认各团队的交付约束。';
  await page.goto('/interview');
  await page.getByLabel('记录一段事实、选择或反思').fill(quote);
  const interview = page.waitForResponse((res) => res.url().endsWith('/api/interview') && res.request().method() === 'POST');
  await page.getByRole('button', { name: '保存并分析' }).click();
  expect((await interview).status()).toBe(201);
  await expect(page.getByText('访谈证据已保存')).toBeVisible();

  await page.goto('/cognition');
  const hypothesis = page.getByRole('article').filter({ hasText: '紧急协作时倾向先界定影响' });
  const denial = '这是针对单次任务的策略，不能概括为普遍习惯。';
  page.once('dialog', (dialog) => dialog.accept(denial));
  await hypothesis.getByRole('button', { name: '纠正 / 否认' }).click();
  await expect(hypothesis.getByText('已否定', { exact: true })).toBeVisible();
  await expect(hypothesis.getByText(denial).first()).toBeVisible();

  await page.goto('/decisions');
  const scene = page.getByRole('article').filter({ hasText: '信息不完整时如何启动' });
  const preparation = page.waitForResponse((res) => res.url().endsWith('/api/decisions') && res.request().method() === 'POST');
  await scene.getByRole('button', { name: '开始盲测' }).click();
  const response = await preparation;
  expect(response.ok()).toBeTruthy();
  const prepared = await response.json();
  expect(Object.keys(prepared)).toEqual(['scenario']);
  const db = new Database(fileURLToPath(process.env.DATABASE_URL!), { readonly: true, fileMustExist: true });
  const sealed = db.prepare('SELECT id, reason, abstained FROM Prediction WHERE scenarioId = ? AND NOT EXISTS (SELECT 1 FROM DecisionSample WHERE predictionId = Prediction.id)')
    .get(prepared.scenario.id) as { id: string; reason: string; abstained: number } | undefined;
  db.close();
  if (!sealed) throw new Error('No prediction was persisted before the answer.');
  await expect(page.getByText('预测已封存 · 作答前不可见')).toBeVisible();
  await expect(page.locator('body')).not.toContainText(sealed.reason);
  await expect(page.getByText('预测理由', { exact: true })).toHaveCount(0);
  const before = await (await request.get('/api/export')).json();
  expect(JSON.stringify(before)).not.toContain(sealed.id);
  await page.getByRole('radio', { name: '先按经验写完整方案' }).check();
  await page.getByLabel('原因（选填）').fill('我会先写出可以讨论的版本。');
  const answer = page.waitForResponse((res) => res.url().endsWith('/answer') && res.request().method() === 'POST');
  await page.getByRole('button', { name: '提交答案并揭晓' }).click();
  expect(sealed.abstained).toBe(1);
  expect(await (await answer).json()).toMatchObject({ prediction: { id: sealed.id, abstained: true }, evaluation: { choiceCorrect: false }, correction: null });
  await expect(page.getByText('预测已弃答')).toBeVisible();
  await expect(page.getByText(sealed.reason)).toBeVisible();

  await page.goto('/shadow');
  const title = '端到端虚构周报';
  await page.getByLabel('任务名称').fill(title);
  await page.getByLabel('写作情境').fill('通知团队交付安排。');
  await page.getByLabel('镜像草稿（可选）').fill('大家好，本周有一些进度。');
  await page.getByRole('button', { name: '开始任务' }).click();
  await expect(page.getByLabel('最终版本')).toHaveValue('大家好，本周有一些进度。');
  const finalText = '产品和工程已确认验收条件，周五请在会议前反馈。';
  await page.getByLabel('最终版本').fill(finalText);
  await page.getByLabel('编辑原因').fill('明确对象、行动和时间。');
  await page.getByLabel('自评（1–5）').selectOption('5');
  await page.getByRole('button', { name: '保存完成' }).click();
  await expect(page.getByRole('button', { name: /端到端虚构周报.*已完成/ })).toBeVisible();

  await page.goto('/memory');
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('link', { name: '导出 JSON' }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe('mindmirror-export.json');
  const data = JSON.parse(await readFile((await download.path())!, 'utf8'));
  expect(data.evidence).toEqual(expect.arrayContaining([expect.objectContaining({ quote }), expect.objectContaining({ quote: denial })]));
  expect(data.predictionEvaluations).toEqual(expect.arrayContaining([expect.objectContaining({ predictionId: sealed.id, choiceCorrect: false })]));
  expect(data.shadowTasks).toEqual(expect.arrayContaining([expect.objectContaining({ title, finalText, selfRating: 5 })]));
  expect(errors).toEqual([]);
});
