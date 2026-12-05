import { expect, test, type Page } from '@playwright/test';
import { mapAxe, mapContrastSummary } from './map.ts';
import { expectOgImage } from './og-image.ts';
import data from '../src/data/facilities.json' with { type: 'json' };

const SECTION_IDS = ['flow', 'schedule', 'types', 'scoring', 'fee', 'faq', 'sources'];

test.beforeEach(async ({ page }) => {
  await page.route(/^https?:\/\/(?!localhost[:/])/, (route) => route.abort());
});

function collectCspViolations(page: Page): string[] {
  const violations: string[] = [];
  page.on('console', (message) => {
    if (message.text().startsWith('CSP violation:')) violations.push(message.text());
  });
  void page.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (event) => {
      console.error(`CSP violation: ${event.effectiveDirective} ${event.blockedURI}`);
    });
  });
  return violations;
}

async function expectAccessible(page: Page) {
  const results = await mapAxe(page);
  expect(results.flatMap((result) => result.violations)).toEqual([]);
  expect(mapContrastSummary(results)).toEqual([]);
}

test('申込みガイドは JavaScript なしで本文と構造化データを返す', async ({ request }) => {
  const response = await request.get('/guide/');
  expect(response.status()).toBe(200);
  expect(response.headers()['content-security-policy']).toContain("default-src 'self'");
  const html = await response.text();
  expect(html).toContain('<h1 id="guide-heading">大阪市の保育園 申込み・保活ガイド</h1>');
  expect(html).toContain('<link rel="canonical" href="https://osaka.hoiku-map.com/guide/" />');
  expect(html).toContain('<meta property="og:url" content="https://osaka.hoiku-map.com/guide/" />');
  for (const type of ['BreadcrumbList', 'Article', 'FAQPage']) expect(html).toContain(`"@type":"${type}"`);
  for (const id of SECTION_IDS) expect(html).toContain(`id="${id}"`);
  expect(html).not.toContain('<!-- seo:');
  await expectOgImage(request, html);
});

test('末尾のスラッシュがないガイドの URL はガイドへ転送する', async ({ page }) => {
  await page.goto('/guide');
  await expect(page).toHaveURL(/\/guide\/$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('大阪市の保育園 申込み・保活ガイド');
});

test('ガイドを PC のライトモードで表示し、アクセシビリティ違反がなく地図アプリへ移れる', async ({ page }) => {
  const cspViolations = collectCspViolations(page);
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/guide/');
  await expect(page).toHaveTitle(/^大阪市の保育園 申込み・保活ガイド｜/);
  await expect(page.locator('html')).not.toHaveAttribute('data-theme', 'dark');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  for (const id of SECTION_IDS) {
    await expect(page.locator(`#${id} a[href^="https://"]`).first()).toBeVisible();
  }
  await expectAccessible(page);

  await page.getByRole('link', { name: /地図で空きのある施設を探す/ }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('region', { name: '施設一覧' }).getByRole('article').first()).toBeVisible();
  expect(cspViolations).toEqual([]);
});

test('モバイルのダークモードでもガイドを横スクロールなく表示し、アクセシビリティ違反がない', async ({ page }) => {
  const cspViolations = collectCspViolations(page);
  await page.emulateMedia({ colorScheme: 'light' });
  await page.addInitScript(() => localStorage.setItem('find-daycare:theme', 'dark'));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/guide/');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await expectAccessible(page);
  expect(cspViolations).toEqual([]);
});

test('ガイドから区ページへ、トップのアプリのフッターからガイドへたどれる', async ({ page }) => {
  await page.goto('/guide/');
  const wards = page.getByRole('navigation', { name: '区別の空き状況' }).getByRole('link');
  await expect(wards).toHaveCount(data.wards.length + 1);
  await wards.getByText('北区', { exact: true }).click();
  await expect(page).toHaveURL(/\/kita\/$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('大阪市北区の保育園 空き状況');

  const response = await page.goto('/');
  expect(await response!.text()).toContain('<a href="/guide/">');
  await page.getByRole('link', { name: '申込みの流れ・日程・利用調整の点数を確認する（申込みガイド）' }).click();
  await expect(page).toHaveURL(/\/guide\/$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('大阪市の保育園 申込み・保活ガイド');
});
