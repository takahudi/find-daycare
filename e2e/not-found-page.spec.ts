import { expect, test, type Page } from '@playwright/test';
import { mapAxe, mapContrastSummary } from './map.ts';

const MISSING_PATHS = ['/unknown/', '/facility/nonexistent/'];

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
  const results = await mapAxe(page, []);
  expect(results.flatMap((result) => result.violations)).toEqual([]);
  expect(mapContrastSummary(results)).toEqual([]);
}

for (const path of MISSING_PATHS) {
  test(`存在しない URL（${path}）は 404 と独自の案内ページを返す`, async ({ request }) => {
    const response = await request.get(path);
    expect(response.status()).toBe(404);
    expect(response.headers()['content-security-policy']).toContain("default-src 'self'");
    const html = await response.text();
    expect(html).toContain('<h1 id="not-found-heading">ページが見つかりません</h1>');
    expect(html).toContain('<meta name="robots" content="noindex" />');
    expect(html).not.toContain('rel="canonical"');
    expect(html).not.toContain('<!-- seo:');
  });
}

test('404 ページを PC のライトモードで表示し、トップ・ガイド・区ページへ移れる', async ({ page }) => {
  const cspViolations = collectCspViolations(page);
  await page.emulateMedia({ colorScheme: 'light' });
  const response = await page.goto('/unknown/');
  expect(response?.status()).toBe(404);
  await expect(page).toHaveTitle(/^ページが見つかりません｜/);
  await expect(page.locator('html')).not.toHaveAttribute('data-theme', 'dark');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await expectAccessible(page);

  await page.getByRole('link', { name: '北区' }).click();
  await expect(page).toHaveURL(/\/kita\/$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('大阪市北区の保育園 空き状況');

  await page.goto('/unknown/');
  await page.getByRole('link', { name: '申込み・保活ガイド' }).click();
  await expect(page).toHaveURL(/\/guide\/$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('大阪市の保育園 申込み・保活ガイド');

  await page.goto('/unknown/');
  await page.getByRole('link', { name: /地図で空きのある施設を探す/ }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('region', { name: '施設一覧' }).getByRole('article').first()).toBeVisible();
  expect(cspViolations).toEqual([]);
});

test('モバイルのダークモードでも 404 ページを横スクロールなく表示し、アクセシビリティ違反がない', async ({ page }) => {
  const cspViolations = collectCspViolations(page);
  await page.emulateMedia({ colorScheme: 'light' });
  await page.addInitScript(() => localStorage.setItem('find-daycare:theme', 'dark'));
  await page.setViewportSize({ width: 390, height: 844 });
  const response = await page.goto('/facility/nonexistent/');
  expect(response?.status()).toBe(404);
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await expectAccessible(page);
  expect(cspViolations).toEqual([]);
});
