import { expect, test, type Page } from '@playwright/test';

async function waitForServiceWorkerControl(page: Page) {
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) {
      await new Promise<void>((resolve) => {
        navigator.serviceWorker.addEventListener('controllerchange', () => resolve(), { once: true });
        window.setTimeout(resolve, 4_000);
      });
    }
  });
}

test('Quick answers an official question and persists XP', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.quick-card')).toBeVisible();
  await expect(page.locator('.quick-card')).toContainText('Matemática A');

  await page.locator('.quick-card .option-letter').filter({ hasText: /^D$/ }).click();

  await expect(page.locator('.quick-result .feedback-panel')).toContainText('Certa!');
  await expect(page.locator('.quick-result .feedback-score strong')).toHaveText('12');
  await expect(page.locator('.quick-result .feedback-score span')).toHaveText('de 12 pts');
  await page.getByRole('button', { name: 'Porquê?' }).click();
  await expect(page.getByRole('dialog', { name: 'Porquê?' })).toBeVisible();

  await page.goto('/progress');
  await expect(page.locator('.stat-card').filter({ hasText: 'XP total' })).toContainText('10');
  await page.reload();
  await expect(page.locator('.stat-card').filter({ hasText: 'XP total' })).toContainText('10');
});

test('full exam grades an objective item and shows the section totals', async ({ page }) => {
  await page.goto('/exams/mat-a-635-2026-f1');
  await expect(page.locator('.detail-hero')).toContainText('Matemática A');
  await expect(page.locator('.question-row')).toHaveCount(21);

  await page.getByRole('link', { name: /Fazer exame/ }).click();
  await expect(page.locator('.question-card')).toContainText('Item 1');

  await page.locator('.question-card .option-letter').filter({ hasText: /^D$/ }).click();
  await page.locator('.question-card').getByRole('button', { name: /Verificar resposta/ }).click();
  await expect(page.locator('.question-card .feedback-panel')).toContainText('Resposta certa.');

  await page.getByRole('button', { name: 'Terminar exame', exact: true }).click();
  await expect(page.locator('.results-page')).toBeVisible();
  await expect(page.locator('.results-hero h1')).toContainText('12 / 200 pontos');
  await expect(page.locator('.results-hero')).toContainText('1 de 21 itens trabalhados');
  await expect(page.locator('.result-section-card').first()).toContainText('12 / 158');
  await expect(page.locator('.result-question-row').first()).toContainText('12 / 12');
});

test('downloaded Quick and exam packs work offline', async ({ page, context, request }) => {
  const examsResponse = await request.get('/api/exams');
  const allExams = ((await examsResponse.json()) as { exams: unknown[] }).exams.length;
  await page.goto('/');
  await expect(page.locator('.quick-card')).toBeVisible();
  await page.getByRole('button', { name: 'Temas' }).click();
  await page.getByRole('button', { name: /Guardar Quick/ }).click();
  await expect(page.getByRole('button', { name: /Quick offline/ })).toBeVisible({ timeout: 15_000 });

  await page.goto('/exams/mat-a-635-2026-f1');
  await expect(page.locator('.detail-hero')).toBeVisible();
  await page.getByRole('button', { name: /Guardar offline/ }).click();
  await expect(page.getByText('Disponível offline')).toBeVisible({ timeout: 15_000 });

  await waitForServiceWorkerControl(page);
  await page.goto('/');
  await waitForServiceWorkerControl(page);
  await expect(page.locator('.quick-card')).toBeVisible();

  await context.setOffline(true);
  try {
    await page.goto('/exams');
    await expect(page.locator('.exam-card')).toHaveCount(allExams);
    const offlineCard = page.locator('.exam-card').filter({ hasText: 'Offline' });
    await expect(offlineCard).toHaveCount(1);
    await expect(offlineCard).toContainText('Matemática A');
    await expect(offlineCard).toContainText('1.ª Fase 2026');

    await page.goto('/');
    await expect(page.locator('.quick-card')).toBeVisible();
    await expect(page.locator('.quick-card')).toContainText('Matemática A');
  } finally {
    await context.setOffline(false);
  }
});
test('Quick filters questions by topic', async ({ page, request }) => {
  const response = await request.get('/api/quick');
  const items = ((await response.json()) as { items: Array<{ topics: string[] }> }).items;
  const total = items.length;
  const sucessoesCount = items.filter((item) => item.topics.includes('sucessoes')).length;

  await page.goto('/');
  await expect(page.locator('.quick-card')).toBeVisible();
  await expect(page.locator('.quick-progress-row')).toContainText(`de ${total}`);

  await page.getByRole('button', { name: 'Temas' }).click();
  await page.getByRole('button', { name: /Sucessões/ }).click();
  await expect(page).toHaveURL(/tema=sucessoes/);
  await expect(page.locator('.quick-topic-summary')).toContainText('Sucessões');
  await expect(page.locator('.quick-topic-summary')).toContainText(
    `${sucessoesCount} perguntas`,
  );
  await expect(page.locator('.quick-progress-row')).toContainText(`de ${sucessoesCount}`);
  await expect(page.locator('.quick-card .topic-pill').first()).toContainText('Sucessões');

  await page.getByRole('button', { name: 'Temas' }).click();
  await page.getByRole('button', { name: /^Todos/ }).click();
  await expect(page).not.toHaveURL(/tema=/);
  await expect(page.locator('.quick-progress-row')).toContainText(`de ${total}`);
});
