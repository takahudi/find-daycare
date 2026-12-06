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

async function expectAccessible(page: Page, selectors: string[] = []) {
  const results = await mapAxe(page, selectors);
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

test('点数シミュレーターで条件を選ぶと合計点数と内訳が変わり、リセットで既定に戻る', async ({ page }) => {
  const cspViolations = collectCspViolations(page);
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/guide/');
  const calc = page.getByRole('form', { name: '点数シミュレーター' });
  const total = calc.locator('[data-score="total"]');
  const baseDetail = calc.locator('[data-score="base-detail"]');
  const parent1 = calc.getByRole('group', { name: '保護者1（ひとり親世帯等は本人）の状況' });
  const parent2 = calc.getByRole('group', { name: '保護者2の状況' });
  await expect(total).toHaveText('200点');
  await expect(baseDetail).toHaveText('保護者1 100点＋保護者2 100点');

  await parent2.getByRole('radio', { name: /^就労内定/ }).check();
  await expect(parent2.getByRole('radio', { name: /^月120時間以上/ })).toHaveAccessibleName(/80点$/);
  await parent2.getByRole('radio', { name: /^月120時間以上/ }).check();
  await expect(total).toHaveText('180点');

  await calc.getByRole('radio', { name: 'ひとり親世帯等' }).check();
  await expect(parent2).toBeHidden();
  await expect(calc.getByText('ひとり親世帯等は＋100点が自動で加算されます。')).toBeVisible();
  await expect(parent1.getByRole('radio', { name: /^月64時間以上/ })).toHaveAccessibleName(/100点$/);
  await parent1.getByRole('radio', { name: /^月48時間以上/ }).check();
  await expect(total).toHaveText('190点');
  await expect(baseDetail).toHaveText('本人 90点＋ひとり親世帯等 100点');

  await calc
    .getByRole('group', { name: '利用中のきょうだいと同じ施設を希望' })
    .getByRole('radio', { name: /^1人が利用中/ })
    .check();
  await expect(total).toHaveText('197点');
  await calc.getByRole('checkbox', { name: /^20歳以上65歳未満の同居親族に預けられる/ }).check();
  await expect(total).toHaveText('190点');
  await expect(calc.locator('[data-score="adjustment"]')).toHaveText('+0点');
  await expect(calc.getByRole('list', { name: '選んでいる調整指数' }).getByRole('listitem')).toHaveText([
    'きょうだいと同じ施設（1人が利用中） +7点',
    '同居親族に預けられる -7点',
  ]);

  await calc.getByRole('radio', { name: /^転所希望/ }).check();
  await expect(total).toHaveText('95点');
  await expect(baseDetail).toHaveText('（本人 90点＋ひとり親世帯等 100点）×0.5（転所希望）');

  // 選択中の見た目もコントラスト基準を満たすか確かめる（結果欄が上に貼り付かない位置で検査する）。
  await page.evaluate(() => window.scrollTo(0, 0));
  await expectAccessible(page);

  await calc.getByRole('button', { name: '条件をリセット' }).click();
  await expect(total).toHaveText('200点');
  await expect(parent2).toBeVisible();
  await expect(calc.getByRole('radio', { name: 'ふたり親' })).toBeChecked();
  await expect(calc.getByRole('list', { name: '選んでいる調整指数' }).getByRole('listitem')).toHaveText(['なし']);
  expect(cspViolations).toEqual([]);
});

for (const [device, viewport] of [
  ['PC', { width: 1280, height: 800 }],
  ['モバイル', { width: 375, height: 667 }],
] as const) {
  test(`${device}で地図アプリのヘッダーからガイドへ移れる`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.goto('/');
    const banner = page.getByRole('banner');
    const link = banner.getByRole('link', { name: '申込みガイド' });
    const [linkBox, toggleBox, infoBox] = await Promise.all([
      link.boundingBox(),
      banner.getByRole('button', { name: 'ライトモードに切り替え', exact: true }).boundingBox(),
      banner.getByRole('button', { name: /空き情報と出典の詳細/ }).boundingBox(),
    ]);
    if (device === 'PC') {
      expect(linkBox!.x + linkBox!.width).toBeLessThanOrEqual(toggleBox!.x);
      expect(Math.abs(linkBox!.y + linkBox!.height / 2 - (toggleBox!.y + toggleBox!.height / 2))).toBeLessThanOrEqual(2);
    } else {
      // モバイル（iPhone SE 幅 375px）では時点ピルの右隣にガイドが並び、時点ピルは1行に収まる。
      expect(infoBox!.x + infoBox!.width).toBeLessThanOrEqual(linkBox!.x);
      expect(Math.abs(linkBox!.y + linkBox!.height / 2 - (infoBox!.y + infoBox!.height / 2))).toBeLessThanOrEqual(2);
      expect(infoBox!.height).toBeLessThanOrEqual(32);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await expectAccessible(page, ['header:has(h1)']);

    await link.click();
    await expect(page).toHaveURL(/\/guide\/$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('大阪市の保育園 申込み・保活ガイド');
  });
}
