import { expect, test } from '@playwright/test';

test('search questions and build a custom mock test', async ({ page }) => {
  await page.goto('/questions');
  await expect(page.getByRole('heading', { name: 'Perguntas' })).toBeVisible();

  await page.locator('#question-search').fill('joão');
  const firstResult = page.locator('.search-result-card').first();
  await expect(firstResult).toBeVisible();
  await expect(firstResult).toContainText('João');

  await firstResult.locator('.search-result-actions button').click();
  await expect(page.locator('.mock-tray')).toContainText('1 pergunta no teste');

  await page.locator('.mock-tray').click();
  await expect(page).toHaveURL(/\/teste$/);
  await expect(page.locator('.test-builder-item')).toHaveCount(1);

  await page.getByRole('button', { name: /Começar teste/ }).first().click();
  await expect(page.locator('.test-map-btn')).toHaveCount(1);
  await page.locator('.question-card .option-btn').first().click();
  await page.getByRole('button', { name: /Verificar resposta/ }).click();
  await expect(page.locator('.question-card .feedback-panel')).toBeVisible();

  await page.getByRole('button', { name: /Terminar teste/ }).click();
  await expect(page.locator('.results-hero')).toContainText('O meu teste');
  await expect(page.locator('.result-question-row')).toHaveCount(1);
});
