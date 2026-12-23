import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import type { QuickItem } from '../../shared/types';

interface QuickPayload {
  items: QuickItem[];
}

async function quickById(request: APIRequestContext): Promise<Map<string, QuickItem>> {
  const response = await request.get('/api/quick');
  expect(response.ok()).toBeTruthy();
  const payload = (await response.json()) as QuickPayload;
  return new Map(payload.items.map((item) => [item.id, item]));
}

async function registerAccount(page: Page, name: string, email: string): Promise<void> {
  await page.goto('/account?next=/battles');
  await page.getByRole('tab', { name: 'Criar conta' }).click();
  await page.locator('#account-name').fill(name);
  await page.locator('#account-email').fill(email);
  await page.locator('#account-password').fill('segredo123');
  await page.locator('.auth-form button[type="submit"]').click();
  await expect(page).toHaveURL(/\/battles$/);
  await expect(page.locator('.battle-rating-number strong')).toHaveText('1200');
  await expect(page.locator('.battle-provisional')).toContainText('Provisional');
}

async function answerCorrectly(page: Page, item: QuickItem): Promise<void> {
  const card = page.locator('.battle-question-card');
  if (item.kind === 'multiple-choice') {
    await card
      .locator('.option-letter')
      .filter({ hasText: new RegExp(`^${item.correctOptionId ?? ''}$`) })
      .click();
  } else {
    await card.locator('#battle-short-answer').fill(item.correctAnswer?.value ?? '');
  }
  await card.getByRole('button', { name: 'Responder', exact: true }).click();
}

async function answerIncorrectly(page: Page, item: QuickItem): Promise<void> {
  const card = page.locator('.battle-question-card');
  if (item.kind === 'multiple-choice') {
    const wrong = item.correctOptionId === 'A' ? 'B' : 'A';
    await card.locator('.option-letter').filter({ hasText: new RegExp(`^${wrong}$`) }).click();
  } else {
    await card.locator('#battle-short-answer').fill('resposta-errada-xyz');
  }
  await card.getByRole('button', { name: 'Responder', exact: true }).click();
}

test('accounts play an own-rhythm 10-question battle and keep rating and history', async ({
  browser,
  request,
}) => {
  test.setTimeout(120_000);
  const items = await quickById(request);
  const stamp = Date.now();
  const emailA = `aluno-a-${stamp}@exemplo.pt`;
  const emailB = `aluno-b-${stamp}@exemplo.pt`;

  const contextA = await browser.newContext();
  const contextB = await browser.newContext();
  const pageA = await contextA.newPage();
  const pageB = await contextB.newPage();

  try {
    await registerAccount(pageA, 'Aluno A', emailA);
    await registerAccount(pageB, 'Aluno B', emailB);

    await pageA.getByRole('button', { name: /Procurar adversário/ }).click();
    await pageB.getByRole('button', { name: /Procurar adversário/ }).click();

    await expect(pageA.locator('.battle-question-card')).toBeVisible({ timeout: 20_000 });
    await expect(pageB.locator('.battle-question-card')).toBeVisible({ timeout: 20_000 });

    // Player A answers all 10 at their own rhythm while B has not answered anything yet.
    for (let index = 0; index < 10; index += 1) {
      const card = pageA.locator(`.battle-question-card[data-question-index="${index}"]`);
      await expect(card).toBeVisible({ timeout: 15_000 });
      const questionId = await card.getAttribute('data-question-id');
      const item = items.get(questionId ?? '');
      expect(item).toBeTruthy();
      await answerCorrectly(pageA, item!);
    }

    await expect(pageA.locator('.battle-scoreboard .battle-side.is-own strong')).toHaveText('10');
    await expect(pageA.locator('.battle-wait-card')).toContainText('A aguardar o adversário');
    await expect(pageA.locator('.battle-question-card')).toHaveCount(0);
    await expect(
      pageB.locator('.battle-question-card[data-question-index="0"]'),
    ).toBeVisible();

    // Player B now plays their 10 questions: 5 correct and 5 wrong.
    for (let index = 0; index < 10; index += 1) {
      const card = pageB.locator(`.battle-question-card[data-question-index="${index}"]`);
      await expect(card).toBeVisible({ timeout: 15_000 });
      const questionId = await card.getAttribute('data-question-id');
      const item = items.get(questionId ?? '');
      expect(item).toBeTruthy();
      if (index < 5) await answerCorrectly(pageB, item!);
      else await answerIncorrectly(pageB, item!);
    }

    await expect(pageA.locator('.battle-result-hero')).toBeVisible({ timeout: 15_000 });
    await expect(pageB.locator('.battle-result-hero')).toBeVisible({ timeout: 15_000 });
    await expect(pageA.locator('.battle-result-hero')).toContainText('Vitória!');
    await expect(pageB.locator('.battle-result-hero')).toContainText('Derrota');
    await expect(pageA.locator('.battle-result-score > div').first().locator('strong')).toHaveText(
      '10',
    );
    await expect(pageB.locator('.battle-result-score > div').first().locator('strong')).toHaveText(
      '5',
    );

    const ratingA = Number(await pageA.locator('.battle-result-rating-line strong').innerText());
    const ratingB = Number(await pageB.locator('.battle-result-rating-line strong').innerText());
    expect(ratingA).toBeGreaterThan(1200);
    expect(ratingB).toBeLessThan(1200);
    await expect(pageA.locator('.battle-review-round')).toHaveCount(10);
    await expect(pageA.locator('.battle-review-round').first()).toContainText('Tu: Certa');
    await expect(pageA.locator('.battle-review-round').nth(5)).toContainText('Adversário: Errada');
    await expect(pageA.locator('.battle-review')).toContainText('Enunciado, p.');
    await expect(pageA.locator('.battle-review')).toContainText('Critérios, p.');

    await pageA.getByRole('button', { name: /Jogar novamente/ }).click();
    await expect(pageA.locator('.battle-rating-number strong')).toHaveText(String(ratingA));
    await expect(pageA.locator('.battle-history-row').first()).toContainText('Vitória');
    await expect(pageA.locator('.battle-history-row').first()).toContainText('10 - 5');
    await expect(pageA.locator('.battle-history-row').first()).toContainText('+');

    await pageB.getByRole('button', { name: /Jogar novamente/ }).click();
    await expect(pageB.locator('.battle-rating-number strong')).toHaveText(String(ratingB));
    await expect(pageB.locator('.battle-history-row').first()).toContainText('Derrota');

    // Account profile, logout and login keep the same server-side rating.
    await pageA.goto('/account');
    await expect(pageA.locator('.account-hero')).toContainText('Aluno A');
    await expect(pageA.locator('.account-hero')).toContainText(emailA);
    await pageA.getByRole('button', { name: /Terminar sessão/ }).click();
    await expect(pageA).toHaveURL(/\/$/);

    await pageA.goto('/account?next=/battles');
    await expect(pageA.locator('.auth-form')).toBeVisible();
    await pageA.locator('#account-email').fill(emailA);
    await pageA.locator('#account-password').fill('segredo123');
    await pageA.locator('.auth-form button[type="submit"]').click();
    await expect(pageA).toHaveURL(/\/battles$/);
    await expect(pageA.locator('.battle-rating-number strong')).toHaveText(String(ratingA));
    await expect(pageA.locator('.battle-history-row').first()).toContainText('Vitória');
  } finally {
    await contextA.close();
    await contextB.close();
  }
});
test('private invite link starts a battle with a friend', async ({ browser, request }) => {
  test.setTimeout(120_000);
  const items = await quickById(request);
  const stamp = Date.now();
  const contextA = await browser.newContext();
  const contextB = await browser.newContext();
  const pageA = await contextA.newPage();
  const pageB = await contextB.newPage();
  try {
    await registerAccount(pageA, 'Anfitrião', `host-${stamp}@exemplo.pt`);
    await registerAccount(pageB, 'Convidado', `guest-${stamp}@exemplo.pt`);

    await pageA.getByRole('button', { name: 'Jogar com um amigo' }).click();
    await expect(pageA.locator('.battle-invite-code')).toBeVisible({ timeout: 10_000 });
    const code = (await pageA.locator('.battle-invite-code').innerText()).trim();
    expect(code).toMatch(/^[A-F0-9]{8}$/);
    const link = await pageA.locator('.battle-invite-link-row input').inputValue();
    expect(link).toContain(`/battles?invite=${code}`);

    await pageB.goto(link);
    await expect(pageB.locator('.battle-question-card')).toBeVisible({ timeout: 15_000 });
    await expect(pageA.locator('.battle-question-card')).toBeVisible({ timeout: 15_000 });

    for (let index = 0; index < 10; index += 1) {
      const cardA = pageA.locator(`.battle-question-card[data-question-index="${index}"]`);
      const cardB = pageB.locator(`.battle-question-card[data-question-index="${index}"]`);
      await expect(cardA).toBeVisible({ timeout: 15_000 });
      await expect(cardB).toBeVisible({ timeout: 15_000 });
      const idA = await cardA.getAttribute('data-question-id');
      const idB = await cardB.getAttribute('data-question-id');
      expect(idA).toBe(idB);
      const item = items.get(idA ?? '');
      expect(item).toBeTruthy();
      await answerCorrectly(pageA, item!);
      if (index < 3) await answerCorrectly(pageB, item!);
      else await answerIncorrectly(pageB, item!);
    }

    await expect(pageA.locator('.battle-result-hero')).toBeVisible({ timeout: 15_000 });
    await expect(pageB.locator('.battle-result-hero')).toBeVisible({ timeout: 15_000 });
    await expect(pageA.locator('.battle-result-hero')).toContainText('Vitória!');
    await expect(pageB.locator('.battle-result-hero')).toContainText('Derrota');
    await expect(pageA.locator('.battle-result-score > div').first().locator('strong')).toHaveText('10');
    await expect(pageB.locator('.battle-result-score > div').first().locator('strong')).toHaveText('3');
    await expect(pageA.locator('.battle-review-round')).toHaveCount(10);
  } finally {
    await contextA.close();
    await contextB.close();
  }
});
