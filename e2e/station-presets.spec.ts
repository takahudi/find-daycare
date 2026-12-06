import { expect, test, type Page } from '@playwright/test';
import { mapAxe } from './map.ts';

const externalRequests = new WeakMap<Page, string[]>();

test.beforeEach(async ({ page }) => {
  const requests: string[] = [];
  externalRequests.set(page, requests);
  page.on('request', (request) => {
    if (/^https?:\/\/(?!localhost[:/])/.test(request.url())) requests.push(request.url());
  });
  await page.route(/^https?:\/\/(?!localhost[:/])/, (route) => route.abort());
  await page.goto('/');
});

test.afterEach(async ({ page }) => {
  expect(externalRequests.get(page), '駅の選択は外部に通信しない').toEqual([]);
});

const banner = (page: Page) => page.getByRole('banner');
const stationsTrigger = (page: Page) => banner(page).getByRole('button', { name: '駅から', exact: true });
const stationPanel = (page: Page) => banner(page).getByRole('group', { name: '駅を選んで距離順に表示' });

async function expectHomeAt(page: Page, label: string) {
  await expect(page.getByRole('status')).toHaveText([new RegExp(`${label}.*からの直線距離`)]);
  await expect(page.getByRole('region', { name: '施設一覧' }).getByRole('article').first()).toContainText('自宅から');
  await expect(page.getByRole('combobox', { name: '並び順' })).toHaveValue('distance');
}

async function expectStationPanelAccessible(page: Page) {
  const [results] = await mapAxe(page, ['[aria-label="駅を選んで距離順に表示"]']);
  const details = results.violations
    .map((violation) => `${violation.id}: \n${violation.nodes.map((node) => node.target.join(' ')).join('\n')}`)
    .join('\n');
  expect(results.violations, details).toEqual([]);
}

async function expectNoHorizontalOverflow(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
}

test('主要駅をワンタップで起点にし、距離順に並べる', async ({ page }) => {
  await expect(stationsTrigger(page)).toHaveAttribute('aria-expanded', 'false');
  await stationsTrigger(page).click();
  await expect(stationsTrigger(page)).toHaveAttribute('aria-expanded', 'true');
  await expect(stationPanel(page).getByRole('searchbox', { name: '駅名・路線名で絞り込み' })).toBeFocused();
  await expectNoHorizontalOverflow(page);
  await expectStationPanelAccessible(page);

  await stationPanel(page).getByRole('group', { name: '主要駅' }).getByRole('button', { name: '梅田', exact: true }).click();

  await expect(stationPanel(page)).toHaveCount(0);
  await expectHomeAt(page, '梅田駅');
  const home = await page.evaluate(() => JSON.parse(localStorage.getItem('find-daycare:home')!));
  expect(home).toMatchObject({ label: '梅田駅' });
});

test('ひらがなや路線名で駅を絞り込んで選べる', async ({ page }) => {
  await stationsTrigger(page).click();
  const filter = stationPanel(page).getByRole('searchbox', { name: '駅名・路線名で絞り込み' });

  await filter.fill('存在しない駅');
  await expect(stationPanel(page).getByText('該当する駅が見つかりません')).toBeVisible();

  await filter.fill('てんのうじ');
  await expect(stationPanel(page).getByRole('group', { name: '主要駅' })).toHaveCount(0);
  await stationPanel(page)
    .getByRole('button', { name: /^天王寺駅/ })
    .click();
  await expectHomeAt(page, '天王寺駅');

  await stationsTrigger(page).click();
  await stationPanel(page).getByRole('searchbox', { name: '駅名・路線名で絞り込み' }).fill('御堂筋線 淀川区');
  const results = stationPanel(page).getByRole('list', { name: '該当する駅' }).getByRole('button');
  await expect(results).toHaveText([/^新大阪駅/, /^西中島南方駅/, /^東三国駅/]);
  await results.filter({ hasText: '新大阪駅' }).click();
  await expectHomeAt(page, '新大阪駅');
});

test('住所欄に駅名を入れると、住所検索をせずに駅を起点にする', async ({ page }) => {
  await page.getByRole('searchbox', { name: '自宅の住所' }).fill('難波駅');
  await banner(page).getByRole('button', { name: '近い順に並べる' }).click();
  await expect(page.getByRole('searchbox', { name: '自宅の住所' })).toHaveCount(0);
  await expectHomeAt(page, '難波駅');
});

test('モバイルでは折りたたんだバーの「駅から」で選び、Escape で閉じられる', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(banner(page).getByRole('button', { name: '自宅を設定して距離順に表示' })).toBeVisible();
  await expect(stationsTrigger(page)).toHaveCount(1);

  await stationsTrigger(page).click();
  await expect(stationPanel(page)).toBeVisible();
  await expectNoHorizontalOverflow(page);
  await expectStationPanelAccessible(page);

  await page.keyboard.press('Escape');
  await expect(stationPanel(page)).toHaveCount(0);
  await expect(stationsTrigger(page)).toHaveAttribute('aria-expanded', 'false');
  await expect(stationsTrigger(page)).toBeFocused();

  await stationsTrigger(page).click();
  await stationPanel(page).getByRole('group', { name: '主要駅' }).getByRole('button', { name: '京橋', exact: true }).click();
  await expectHomeAt(page, '京橋駅');

  // 自宅を設定した後も、バーから駅を選び直せる
  await stationsTrigger(page).click();
  await stationPanel(page).getByRole('group', { name: '主要駅' }).getByRole('button', { name: '本町', exact: true }).click();
  await expectHomeAt(page, '本町駅');
  await expectNoHorizontalOverflow(page);
});
