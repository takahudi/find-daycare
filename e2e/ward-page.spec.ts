import { expect, test } from '@playwright/test';
import { mapAxe, mapContrastSummary } from './map.ts';
import { expectOgImage } from './og-image.ts';
import data from '../src/data/facilities.json' with { type: 'json' };

const kita = data.wards.find((w) => w.id === 'kita')!;
const kitaCount = data.facilities.filter((f) => f.ward === 'kita').length;

test.beforeEach(async ({ page }) => {
  await page.route(/^https?:\/\/(?!localhost[:/])/, (route) => route.abort());
});

test('区ページは JavaScript なしで施設一覧と構造化データを返す', async ({ request }) => {
  const response = await request.get('/kita/');
  expect(response.status()).toBe(200);
  expect(response.headers()['content-security-policy']).toContain("default-src 'self'");
  const html = await response.text();
  expect(html).toContain(`<h1 id="ward-heading">大阪市北区の保育園 空き状況</h1>`);
  expect(html).toContain('<link rel="canonical" href="https://osaka.hoiku-map.com/kita/" />');
  expect(html.match(/<article class="facility /g)).toHaveLength(kitaCount);
  expect(html).toContain('"@type":"ItemList"');
  expect(html).not.toContain('<!-- seo:');
  expect(html).toContain('<meta property="og:url" content="https://osaka.hoiku-map.com/kita/" />');
  await expectOgImage(request, html);
});

test('区ページを表示し、地図アプリをその区に絞って開ける', async ({ page }) => {
  const cspViolations: string[] = [];
  page.on('console', (message) => {
    if (message.text().startsWith('CSP violation:')) cspViolations.push(message.text());
  });
  await page.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (event) => {
      console.error(`CSP violation: ${event.effectiveDirective} ${event.blockedURI}`);
    });
  });
  await page.goto('/kita/');
  await expect(page).toHaveTitle(/^大阪市北区の保育園 空き状況（\d{4}年\d{1,2}月入所）｜\d+施設$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('大阪市北区の保育園 空き状況');
  await expect(page.getByRole('heading', { level: 3 })).toHaveCount(kitaCount);
  await expect(page.getByRole('navigation', { name: 'パンくずリスト' }).getByRole('link', { name: '北区' })).toHaveAttribute(
    'aria-current',
    'page',
  );
  // 入所日を過ぎているかはブラウザの日時で判定する
  const expired = Date.now() >= Date.parse(`${kita.admissionDate}T00:00:00+09:00`);
  await expect(page.getByRole('note')).toHaveCount(expired ? 1 : 0);

  const results = await mapAxe(page);
  expect(results.flatMap((result) => result.violations)).toEqual([]);
  // 「受入れ対象外」の斜線（グラデーション）は axe が背景色を判定できない。アプリと同じ配色で、コントラストは src/app/theme.test.ts で検証している
  expect(mapContrastSummary(results).filter((item) => !item.target.join(' ').includes('.na'))).toEqual([]);

  await page.getByRole('link', { name: /^地図で北区の施設を探す/ }).click();
  await expect(page).toHaveURL(/\/\?ward=kita$/);
  const cards = page.getByRole('region', { name: '施設一覧' }).getByRole('article');
  await expect(cards.first()).toBeVisible();
  await expect(cards).toHaveCount(kitaCount);
  expect(cspViolations).toEqual([]);
});

test('区ページの「地図で見る」は施設を選んだ状態でアプリを開く', async ({ page }) => {
  await page.goto('/kita/');
  const article = page.locator('article.facility').first();
  const name = await article.getByRole('heading', { level: 3 }).textContent();
  await article.getByRole('link', { name: '地図で見る' }).click();
  await expect(page).toHaveURL(/\/\?ward=kita&facility=kita-/);
  await expect(page.locator('article[aria-current="true"]').getByRole('heading', { level: 2 })).toHaveText(name!);
});

test('モバイルのダークモードでも区ページを横スクロールなく表示し、アクセシビリティ違反がない', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.addInitScript(() => localStorage.setItem('find-daycare:theme', 'dark'));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/kita/');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  const results = await mapAxe(page);
  expect(results.flatMap((result) => result.violations)).toEqual([]);
  expect(mapContrastSummary(results).filter((item) => !item.target.join(' ').includes('.na'))).toEqual([]);
});

test('末尾のスラッシュがない区のURLは区ページへ転送する', async ({ page }) => {
  await page.goto('/kita');
  await expect(page).toHaveURL(/\/kita\/$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('大阪市北区の保育園 空き状況');
});

test('トップページとアプリのフッターから全区のページへたどれる', async ({ page, request }) => {
  const response = await page.goto('/');
  const html = await response!.text();
  expect(html).toContain('<meta property="og:url" content="https://osaka.hoiku-map.com/" />');
  await expectOgImage(request, html);
  for (const ward of data.wards) expect(html).toContain(`<a href="/${ward.id}/">${ward.name}</a>`);

  const footerLinks = page.getByRole('navigation', { name: '区別の空き状況' }).getByRole('link');
  await expect(footerLinks).toHaveCount(data.wards.length);
  for (const href of await footerLinks.evaluateAll((links) => links.map((a) => a.getAttribute('href')))) {
    expect((await request.get(href!)).status(), href!).toBe(200);
  }
});

test('sitemap.xml にトップ・申込みガイド・AI エージェント連携ガイド・全区・全施設のページを載せる', async ({ request }) => {
  const response = await request.get('/sitemap.xml');
  expect(response.status()).toBe(200);
  const locs = [...(await response.text()).matchAll(/<loc>(.*?)<\/loc>/g)].map((m) => m[1]);
  expect(locs).toEqual([
    'https://osaka.hoiku-map.com/',
    'https://osaka.hoiku-map.com/guide/',
    'https://osaka.hoiku-map.com/ai/',
    ...data.wards.map((w) => `https://osaka.hoiku-map.com/${w.id}/`),
    ...data.facilities.map((f) => `https://osaka.hoiku-map.com/facility/${encodeURIComponent(f.id)}/`),
  ]);
});
