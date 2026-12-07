import { expect, test, type Page } from '@playwright/test';
import {
  cssColor,
  expectSelectedPinCount,
  mapAxe,
  mapContrastSummary,
  openVisibleUnlicensedPopup,
  pixelAt,
  renderedPins,
  viewToggle,
} from './map.ts';
import data from '../src/data/facilities.json' with { type: 'json' };

const DARK_BG = 'rgb(16, 21, 20)';
const DARK_SURFACE = 'rgb(25, 33, 32)';
const DARK_INK = 'rgb(238, 244, 243)';
const LIGHT_BG = 'rgb(243, 246, 246)';
const LIGHT_SURFACE = 'rgb(255, 255, 255)';

const violationsByPage = new WeakMap<Page, string[]>();

// 入所日を過ぎると空き情報の期限切れ警告でヘッダーが高くなる。実行日やデータの更新時期に結果が左右されないよう、
// 位置を測るテストは最も早い入所日の前日に時刻を固定し、警告のない状態で検査する。
const beforeAdmission = new Date(
  Math.min(...data.wards.map((ward) => Date.parse(`${ward.admissionDate}T00:00:00+09:00`))) - 24 * 60 * 60 * 1000,
);

test.beforeEach(async ({ page }) => {
  const violations: string[] = [];
  violationsByPage.set(page, violations);
  page.on('console', (message) => {
    if (message.text().startsWith('CSP violation:')) violations.push(message.text());
  });
  await page.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (event) => {
      console.error(`CSP violation: ${event.effectiveDirective} ${event.blockedURI}`);
    });
  });
  await page.route(/^https?:\/\/(?!localhost[:/])/, (route) => route.abort());
});

test.afterEach(async ({ page }) => {
  expect(violationsByPage.get(page), '読み込みと操作の間に CSP 違反がない').toEqual([]);
});

// ブラウザ UI の配色（index.css の --surface）。media ごとの theme-color の content を、ライト・ダークの順に並べる。
const LIGHT_THEME_COLOR = '#ffffff';
const DARK_THEME_COLOR = '#191c29';

async function expectThemeColors(page: Page, light: string, dark: string) {
  await expect(page.locator('meta[name="theme-color"][media="(prefers-color-scheme: light)"]')).toHaveAttribute('content', light);
  await expect(page.locator('meta[name="theme-color"][media="(prefers-color-scheme: dark)"]')).toHaveAttribute('content', dark);
}

function themeTrigger(page: Page) {
  return page.getByRole('banner').getByRole('button', { name: 'テーマを切り替え', exact: true });
}

function themeMenu(page: Page) {
  return page.getByRole('menu', { name: 'テーマ' });
}

async function chooseTheme(page: Page, label: 'ダーク' | 'ライト' | 'システム') {
  await themeTrigger(page).click();
  await themeMenu(page).getByRole('menuitemradio', { name: label }).click();
  await expect(themeMenu(page)).toHaveCount(0);
  await expect(themeTrigger(page)).toBeFocused();
}

async function expectChecked(page: Page, checked: 'ダーク' | 'ライト' | 'システム') {
  const items = themeMenu(page).getByRole('menuitemradio');
  await expect(items).toHaveText(['ダーク', 'ライト', 'システム']);
  for (const label of ['ダーク', 'ライト', 'システム']) {
    await expect(themeMenu(page).getByRole('menuitemradio', { name: label })).toHaveAttribute(
      'aria-checked',
      String(label === checked),
    );
  }
}

test('デフォルトはシステムの配色設定に従い、未切替ならOSの変更にも追従する', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/');

  const banner = page.getByRole('banner');
  await expect(themeTrigger(page)).toBeVisible();
  await expect(page.locator(':root')).toHaveCSS('background-color', DARK_BG);
  await expect(banner).toHaveCSS('background-color', DARK_SURFACE);
  await expect(page.locator(':root')).not.toHaveAttribute('data-theme', /.+/);

  await themeTrigger(page).click();
  await expectChecked(page, 'システム');
  await page.keyboard.press('Escape');

  await page.emulateMedia({ colorScheme: 'light' });
  await expect(page.locator(':root')).toHaveCSS('background-color', LIGHT_BG);
  await expect(banner).toHaveCSS('background-color', LIGHT_SURFACE);
});

for (const [device, viewport] of [
  ['デスクトップ', { width: 1280, height: 800 }],
  ['モバイル', { width: 390, height: 844 }],
] as const) {
  test(`${device}で右上端のメニューからテーマを選び、再読み込み後も保持し、システムに戻せる`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.emulateMedia({ colorScheme: 'light' });
    await page.clock.setFixedTime(beforeAdmission);
    await page.goto('/');

    const banner = page.getByRole('banner');
    const root = page.locator(':root');
    const trigger = themeTrigger(page);
    await expect(banner.getByRole('note', { name: '入所日を過ぎた空き情報' })).toHaveCount(0);
    await expect(trigger).toBeVisible();
    await expect(trigger).toHaveAttribute('aria-haspopup', 'menu');
    await expect(trigger).toHaveAttribute('aria-expanded', 'false');

    const [bannerBox, buttonBox, headingBox] = await Promise.all([
      banner.boundingBox(),
      trigger.boundingBox(),
      page.getByRole('heading', { level: 1 }).boundingBox(),
    ]);
    expect(bannerBox && buttonBox && headingBox).toBeTruthy();
    // 右上端にあることを座標で確かめる。
    expect(bannerBox!.x + bannerBox!.width - (buttonBox!.x + buttonBox!.width)).toBeLessThanOrEqual(28);
    expect(buttonBox!.y - bannerBox!.y).toBeLessThanOrEqual(32);
    if (device === 'モバイル') {
      expect(buttonBox!.y).toBeLessThan(headingBox!.y + headingBox!.height);
    }

    // メニューはボタンの真下に右揃えで開き、画面からはみ出さない。
    await trigger.click();
    await expect(trigger).toHaveAttribute('aria-expanded', 'true');
    const menu = themeMenu(page);
    await expect(menu).toBeVisible();
    await expectChecked(page, 'システム');
    await expect(menu.getByRole('menuitemradio', { name: 'システム' })).toBeFocused();
    const menuBox = (await menu.boundingBox())!;
    expect(menuBox.y).toBeGreaterThan(buttonBox!.y + buttonBox!.height);
    expect(Math.abs(menuBox.x + menuBox.width - (buttonBox!.x + buttonBox!.width))).toBeLessThanOrEqual(1);
    expect(menuBox.x).toBeGreaterThanOrEqual(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

    // 矢印キーと Home / End でメニュー内のフォーカスが移る。
    await page.keyboard.press('ArrowDown');
    await expect(menu.getByRole('menuitemradio', { name: 'ダーク' })).toBeFocused();
    await page.keyboard.press('ArrowUp');
    await expect(menu.getByRole('menuitemradio', { name: 'システム' })).toBeFocused();
    await page.keyboard.press('Home');
    await expect(menu.getByRole('menuitemradio', { name: 'ダーク' })).toBeFocused();
    await page.keyboard.press('End');
    await expect(menu.getByRole('menuitemradio', { name: 'システム' })).toBeFocused();

    // Escape で閉じてトリガーへフォーカスを戻す。
    await page.keyboard.press('Escape');
    await expect(menu).toHaveCount(0);
    await expect(trigger).toBeFocused();
    await expect(trigger).toHaveAttribute('aria-expanded', 'false');

    // 外側のクリックで閉じる。
    await trigger.click();
    await expect(menu).toBeVisible();
    await page.getByRole('heading', { level: 1 }).click();
    await expect(menu).toHaveCount(0);

    await expectThemeColors(page, LIGHT_THEME_COLOR, DARK_THEME_COLOR);
    await chooseTheme(page, 'ダーク');
    await expect(root).toHaveAttribute('data-theme', 'dark');
    await expect(root).toHaveCSS('background-color', DARK_BG);
    await expect(banner).toHaveCSS('background-color', DARK_SURFACE);
    await expectThemeColors(page, DARK_THEME_COLOR, DARK_THEME_COLOR);
    expect(await page.evaluate(() => localStorage.getItem('find-daycare:theme'))).toBe('dark');

    await page.reload();
    await expect(root).toHaveAttribute('data-theme', 'dark');
    await expectThemeColors(page, DARK_THEME_COLOR, DARK_THEME_COLOR);
    await expect(root).toHaveCSS('background-color', DARK_BG);
    await trigger.click();
    await expectChecked(page, 'ダーク');
    expect((await mapAxe(page, ['[role="menu"]'])).flatMap((result) => result.violations)).toEqual([]);
    await page.keyboard.press('Escape');

    await chooseTheme(page, 'ライト');
    await page.emulateMedia({ colorScheme: 'dark' });
    await expect(root).toHaveAttribute('data-theme', 'light');
    await expect(root).toHaveCSS('background-color', LIGHT_BG);
    await expectThemeColors(page, LIGHT_THEME_COLOR, LIGHT_THEME_COLOR);
    expect(await page.evaluate(() => localStorage.getItem('find-daycare:theme'))).toBe('light');

    await page.reload();
    await expect(root).toHaveAttribute('data-theme', 'light');
    await expect(root).toHaveCSS('background-color', LIGHT_BG);
    await trigger.click();
    await expectChecked(page, 'ライト');
    expect((await mapAxe(page, ['[role="menu"]'])).flatMap((result) => result.violations)).toEqual([]);
    await page.keyboard.press('Escape');

    // システムに戻すと保存値を消し、OS の配色変更に再び追従する。
    await chooseTheme(page, 'システム');
    await expect(root).not.toHaveAttribute('data-theme', /.+/);
    await expectThemeColors(page, LIGHT_THEME_COLOR, DARK_THEME_COLOR);
    expect(await page.evaluate(() => localStorage.getItem('find-daycare:theme'))).toBeNull();
    await expect(root).toHaveCSS('background-color', DARK_BG);
    await page.emulateMedia({ colorScheme: 'light' });
    await expect(root).toHaveCSS('background-color', LIGHT_BG);
  });
}

test('区ページは保存済みのテーマを theme-color にも反映する', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.addInitScript(() => localStorage.setItem('find-daycare:theme', 'dark'));
  await page.goto('/kita/');
  await expect(page.locator(':root')).toHaveAttribute('data-theme', 'dark');
  await expect(page.locator(':root')).toHaveCSS('background-color', DARK_BG);
  await expectThemeColors(page, DARK_THEME_COLOR, DARK_THEME_COLOR);
});

test('ダークモードでは地図・凡例・ポップアップ・ピンもダーク配色に切り替わり、アクセシビリティ違反がない', async ({
  page,
}, testInfo) => {
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 1280, height: 800 });
  const spritePaths: string[] = [];
  page.on('response', (response) => {
    const path = new URL(response.url()).pathname;
    if (path.includes('/map/assets/sprites/')) spritePaths.push(path);
  });

  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/?facility=kita-13311');
  const mapRegion = page.locator('section[aria-label="地図"]');
  const ready = page.locator('[aria-busy]:has(> .maplibregl-map)');
  await expectSelectedPinCount(page, 1);
  await expect(ready).toHaveAttribute('aria-busy', 'false');
  await expect.poll(() => spritePaths.some((path) => path.includes('/sprites/v4/light'))).toBe(true);

  // ライトからダークへ動的に切り替え、ダーク用スプライト・凡例・ポップアップ・ピンが更新されることを確かめる。
  await chooseTheme(page, 'ダーク');
  await expect(page.locator(':root')).toHaveAttribute('data-theme', 'dark');
  await expect.poll(() => spritePaths.some((path) => path.includes('/sprites/v4/dark'))).toBe(true);
  await expect(ready).toHaveAttribute('aria-busy', 'false');

  const mapContainer = mapRegion.locator('[aria-busy]');
  const legend = mapRegion.getByRole('group', { name: '地図の凡例' });
  const popupContent = mapRegion.locator('.maplibregl-popup-content');
  await expect(mapContainer).toHaveCSS('background-color', DARK_BG);
  await expect(legend).toHaveCSS('color', DARK_INK);
  await expect(popupContent).toHaveCSS('background-color', DARK_SURFACE);
  await expect(popupContent).toHaveCSS('color', DARK_INK);

  // ポップアップを閉じ、地図上のピンがダークモードの --open / --full-bg 色に再描画されていることを画素で確かめる。
  await mapRegion.getByRole('button', { name: 'Close popup' }).click();
  const pin = (await renderedPins(page)).find((candidate) => candidate.layer === 'facility-pin-selected')!;
  const expectedFill = await cssColor(page, pin.face.kind === 'facility' && pin.face.vacancy > 0 ? '--open' : '--full-bg');
  await expect
    .poll(async () => {
      const pixel = await pixelAt(page, pin.clientX + 7, pin.clientY);
      return pixel.every((channel, index) => Math.abs(channel - expectedFill[index]) < 24);
    })
    .toBe(true);

  // 絞り込みパネルとポップアップを開いた状態でコントラストとアクセシビリティを検査する。
  const filters = page.getByRole('region', { name: '絞り込み' });
  await filters.getByRole('button', { name: '0歳', exact: true }).click();
  await filters.getByRole('button', { name: /^種別 / }).click();
  await expect(page.getByRole('group', { name: '種別', exact: true })).toBeVisible();
  await openVisibleUnlicensedPopup(page);
  await expect(mapRegion.getByRole('group', { name: '施設の詳細' })).toBeVisible();

  const selectors = [
    'header:has(h1)',
    '[aria-label="絞り込み"]',
    '[aria-label="施設一覧"] > div:first-child',
    '[aria-label="施設一覧"] > footer',
    'section[aria-label="地図"]',
  ];
  const firstCardId = await page
    .getByRole('region', { name: '施設一覧' })
    .getByRole('article')
    .first()
    .getAttribute('data-facility-id');
  if (firstCardId) selectors.push(`article[data-facility-id="${firstCardId}"]`);

  const results = await mapAxe(page, selectors);
  const violations = results.flatMap((result) => result.violations);
  const incomplete = mapContrastSummary(results);
  await testInfo.attach('dark-axe-incomplete', {
    body: JSON.stringify(incomplete, null, 2),
    contentType: 'application/json',
  });
  if (violations.length > 0) {
    await testInfo.attach('dark-axe-violations', {
      body: JSON.stringify(violations, null, 2),
      contentType: 'application/json',
    });
  }
  expect(violations).toEqual([]);
});

test('モバイルのダークモードでリスト表示と地図ポップアップにアクセシビリティ違反がない', async ({ page }) => {
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/');

  const firstCardId = await page
    .getByRole('region', { name: '施設一覧' })
    .getByRole('article')
    .first()
    .getAttribute('data-facility-id');
  const listResults = await mapAxe(page, [
    'header:has(h1)',
    '[aria-label="絞り込み"]',
    '[aria-label="表示切替"]',
    '[aria-label="施設一覧"] > div:first-child',
    ...(firstCardId ? [`article[data-facility-id="${firstCardId}"]`] : []),
  ]);
  expect(listResults.flatMap((result) => result.violations)).toEqual([]);

  await viewToggle(page).getByRole('button', { name: '地図', exact: true }).click();
  const map = page.locator('section[aria-label="地図"]');
  await map.scrollIntoViewIfNeeded();
  await openVisibleUnlicensedPopup(page);
  const mapResults = await mapAxe(page, ['header:has(h1)', '[aria-label="表示切替"]', 'section[aria-label="地図"]']);
  expect(mapResults.flatMap((result) => result.violations)).toEqual([]);
});
