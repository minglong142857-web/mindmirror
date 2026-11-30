import { expect, test } from '@playwright/test';

test('calibrates neuro-cognitive parameters, toggles laboratory mode, executes a sealed 3-way duel, and renders 18-metric phenotype dossier', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });

  await page.goto('/twin-lab');
  await expect(page.getByRole('heading', { name: '仿生认知校准与数字孪生实验舱' })).toBeVisible();
  await expect(page.getByText('损失厌恶 λ')).toBeVisible();

  // Switch between Narrative and Laboratory mode
  await page.getByRole('button', { name: '经典神经科学实验室范式' }).click();
  await expect(page.locator('.stimulus-stage h2')).toContainText(/G₃|C₁|E₂|博弈|范式|等价/);
  await page.getByRole('button', { name: '高张力真实研创抉择' }).click();

  // Complete one adaptive calibration trial
  await page.locator('.stim-option-btn').first().click();
  const calResp = page.waitForResponse((r) => r.url().endsWith('/api/neuro/calibrate') && r.request().method() === 'POST');
  await page.getByRole('button', { name: '锁定选择并更新脑表型后验' }).click();
  expect((await calResp).ok()).toBeTruthy();

  // Enter 3-Way Cryptographic Blind Duel Arena
  await page.getByRole('tab', { name: /2\. 三方加密盲测擂台/ }).click();
  const sealResp = page.waitForResponse((r) => r.url().endsWith('/api/neuro/duel') && r.request().method() === 'POST');
  await page.getByRole('button', { name: /封存双模型预测并应战/ }).first().click();
  const sealedJson = await (await sealResp).json();
  expect(sealedJson.duel.sealHash).toMatch(/^[a-f0-9]{64}$/);
  expect(sealedJson.duel.twinChosenKey).toBeUndefined();

  await expect(page.getByText(/SHA-256 Seal:/)).toBeVisible();
  await page.locator('.stim-option-btn').nth(1).click();
  const revealResp = page.waitForResponse((r) => r.url().includes('/api/neuro/duel/') && r.url().endsWith('/answer'));
  await page.getByRole('button', { name: /提交我的真实选择 · 当场三方开牌/ }).click();
  const revealJson = await (await revealResp).json();
  expect(revealJson.sealVerified).toBe(true);
  await expect(page.getByText('本尊真实拍板')).toBeVisible();
  await expect(page.getByText('你的五阶仿生数字孪生')).toBeVisible();

  // Check full 18-parameter Phenotype Monograph page
  await page.goto('/phenotype');
  await expect(page.getByRole('heading', { name: '计算认知表型与孪生同步率图谱' })).toBeVisible();
  await expect(page.locator('.forest-row')).toHaveCount(18);

  expect(errors).toEqual([]);
});
