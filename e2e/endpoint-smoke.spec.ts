import { expect, test } from '@playwright/test';

const appRoutes = [
  '/',
  'nihongo-o-benkyuo',
  'nihongo-o-benkyuo/kana',
  'nihongo-o-benkyuo/grammar',
  'nihongo-o-benkyuo/grammar/first-introductions',
  'nihongo-o-benkyuo/grammar/question-types',
  'nihongo-o-benkyuo/vocabulary',
  'nihongo-o-benkyuo/vocabulary/first-introductions',
  'nihongo-o-benkyuo/vocabulary/time',
  'nihongo-o-benkyuo/vocabulary/numbers',
];

const docsPages = [
  'docs/index.html',
  'docs/product.html',
  'docs/delivery.html',
  'docs/procedures.html',
  'docs/release.html',
  'docs/post-release.html',
  'docs/pre-release.html',
  'docs/rollback.html',
  'docs/reference.html',
  'docs/ci-workflow.html',
  'docs/delivery-workflow.html',
  'docs/topology.html',
];

for (const route of appRoutes) {
  test(`endpoint smoke: app ${route}`, async ({ page }) => {
    await page.goto(route);
    await expect(page.locator('body')).toBeVisible();
    await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
    await expect(page.getByRole('heading', { name: /Page not found/i })).toHaveCount(0);
  });
}

for (const doc of docsPages) {
  test(`endpoint smoke: ${doc}`, async ({ page }) => {
    const response = await page.goto(doc);
    expect(response?.status(), `HTTP status for ${doc}`).toBeLessThan(400);
    await expect(page.locator('body')).toBeVisible();
    await expect(page.locator('h1, h2').first()).toBeVisible();
  });
}
