import { expect, test, type Page } from '@playwright/test';
import data from '../src/data/facilities.json' with { type: 'json' };
import { MAP_FAILURE_COPY, type MapFailureReason } from '../src/features/map/map-error.ts';
import { expectFacilityPinCount, expectPinProbe, mapAxe, mapContrastSummary } from './map.ts';

const mapRegion = (page: Page) => page.getByRole('region', { name: '地図', exact: true });
const listRegion = (page: Page) => page.getByRole('region', { name: '施設一覧' });
const filterRegion = (page: Page) => page.getByRole('region', { name: '絞り込み' });

test.beforeEach(async ({ context, page }) => {
  await context.route(/^https?:\/\/(?!localhost[:/])/, (route) => route.abort());
  await page.setViewportSize({ width: 1280, height: 800 });
});

async function expectFallback(page: Page, reason: MapFailureReason, timeout?: number) {
  await expect(mapRegion(page).getByRole('alert')).toContainText(MAP_FAILURE_COPY[reason].title, { timeout });
  await expect(mapRegion(page).getByRole('alert')).toContainText('施設一覧・絞り込み・候補リストはこのまま使えます。');
}

async function retry(page: Page, reason: MapFailureReason) {
  await mapRegion(page).getByRole('button', { name: MAP_FAILURE_COPY[reason].actionLabel, exact: true }).click();
}

async function expectListAndFiltersUsable(page: Page) {
  const articles = listRegion(page).getByRole('article');
  await expect(articles.first()).toBeVisible();
  const age = filterRegion(page).getByRole('button', { name: '0歳', exact: true });
  await age.click();
  await expect(age).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText(/件中.*に空きあり/)).toContainText('（0歳クラス）');
  await age.click();
  await expect(age).toHaveAttribute('aria-pressed', 'false');
}

async function expectShortlistUsable(page: Page) {
  const first = listRegion(page).getByRole('article').first();
  const id = await first.getAttribute('data-facility-id');
  await first.getByRole('button', { name: /を候補に追加$/ }).click();
  await expect(page.locator(`article[data-facility-id="${id}"]`).getByRole('button', { name: /を候補から外す$/ })).toBeVisible();
  await expect(filterRegion(page).getByRole('checkbox', { name: /候補/ })).toHaveAccessibleName('★ 候補のみ (1)');
}

async function expectAccessibleInBothThemes(page: Page) {
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    const results = await mapAxe(page, ['section[aria-label="地図"]']);
    expect(results.flatMap((result) => result.violations)).toEqual([]);
    expect(mapContrastSummary(results)).toEqual([]);
  }
  await page.emulateMedia({ colorScheme: 'light' });
}

test('地図の部品を読み込めなくても一覧・絞り込み・候補が使え、再読み込みで地図が出る', async ({ page }) => {
  const chunk = '**/assets/MapView-*.js';
  await page.route(chunk, (route) => route.abort());
  await page.goto('/');
  await expectFallback(page, 'chunk-load');
  await expectListAndFiltersUsable(page);
  await expectShortlistUsable(page);
  await expectAccessibleInBothThemes(page);
  await page.unroute(chunk);
  await retry(page, 'chunk-load');
  await expect(mapRegion(page).getByRole('alert')).toHaveCount(0);
  await expectFacilityPinCount(page, data.facilities.length);
});

test('WebGL が使えない環境では地図の代わりに案内を出し、一覧・絞り込み・候補は使える', async ({ page }) => {
  await page.addInitScript(() => {
    const proto = HTMLCanvasElement.prototype;
    const getContext: Function = Reflect.get(proto, 'getContext');
    Reflect.set(proto, 'getContext', function (this: HTMLCanvasElement, ...args: unknown[]) {
      return args[0] === 'webgl' || args[0] === 'webgl2' ? null : Reflect.apply(getContext, this, args);
    });
  });
  await page.goto('/');
  await expectFallback(page, 'webgl-unsupported');
  await expect(page.locator('.maplibregl-map')).toHaveCount(0);
  await expect(mapRegion(page).locator('[aria-busy]')).toHaveAttribute('aria-busy', 'false');
  await expectListAndFiltersUsable(page);
  await expectShortlistUsable(page);
  await expectAccessibleInBothThemes(page);
});

test('WebGL の描画が失われたら案内を重ね、再表示で地図が戻る', async ({ page }) => {
  await page.goto('/');
  await expectPinProbe(page);
  await expectFacilityPinCount(page, data.facilities.length);
  await page.evaluate(() => {
    const canvas = document.querySelector<HTMLCanvasElement>('.maplibregl-canvas')!;
    canvas.getContext('webgl2')!.getExtension('WEBGL_lose_context')!.loseContext();
  });
  await expectFallback(page, 'webgl-context-lost');
  await expectListAndFiltersUsable(page);
  await expectAccessibleInBothThemes(page);
  await retry(page, 'webgl-context-lost');
  await expect(mapRegion(page).getByRole('alert')).toHaveCount(0);
  await expectFacilityPinCount(page, data.facilities.length);
});

test('地図データの取得が続けて失敗したら案内を出し、再読み込みで地図が戻る', async ({ page }) => {
  const tiles = '**/map/tiles/**';
  await page.route(tiles, (route) => route.fulfill({ status: 500, body: '' }));
  await page.goto('/');
  // 地図の部品と施設一覧の描画を待ってからタイルを取りに行くため、失敗が3回そろうまで既定の待ち時間を超えることがある。
  await expectFallback(page, 'map-error', 20_000);
  await expectListAndFiltersUsable(page);
  await page.unroute(tiles);
  await retry(page, 'map-error');
  await expect(mapRegion(page).getByRole('alert')).toHaveCount(0);
  await expectFacilityPinCount(page, data.facilities.length);
});
