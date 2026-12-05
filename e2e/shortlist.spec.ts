import { expect, test, type Page } from '@playwright/test';
import { expectFacilityPinCount } from './map.ts';
import data from '../src/data/facilities.json' with { type: 'json' };

const STORAGE_KEY = 'find-daycare:shortlist';
const cards = (page: Page) => page.getByRole('article');
const cardIds = (page: Page) =>
  cards(page).evaluateAll((nodes) => nodes.map((node) => node.getAttribute('data-facility-id') ?? ''));
const sorted = (ids: readonly string[]) => ids.toSorted((a, b) => a.localeCompare(b));
const card = (page: Page, id: string) => page.locator(`article[data-facility-id="${id}"]`);
const star = (page: Page, id: string) => card(page, id).getByRole('button', { name: /^.+を候補(に追加|から外す)$/ });
const storedIds = (page: Page) =>
  page.evaluate((key) => {
    const stored: unknown = JSON.parse(localStorage.getItem(key) ?? '[]');
    return Array.isArray(stored) ? stored.filter((id: unknown): id is string => typeof id === 'string') : [];
  }, STORAGE_KEY);
const seedShortlist = async (page: Page, ids: string[]) => {
  await page.goto('/');
  await page.evaluate(([key, value]) => localStorage.setItem(key, value), [STORAGE_KEY, JSON.stringify(ids)] as const);
};
const shortlistChip = (page: Page) => page.getByRole('region', { name: '絞り込み' }).getByRole('checkbox', { name: /候補/ });
const facilityName = (id: string) => data.facilities.find((f) => f.id === id)!.name;

test.beforeEach(async ({ context, page }) => {
  await context.route(/^https?:\/\/(?!localhost[:/])/, (route) => route.abort());
  await page.setViewportSize({ width: 1280, height: 800 });
});

test('候補に追加・解除でき、再読み込み後も残る', async ({ page }) => {
  await page.goto('/');
  await expect(shortlistChip(page)).toBeDisabled();
  const [first = '', second = ''] = await cardIds(page);

  await star(page, first).click();
  await star(page, second).click();
  await expect(star(page, first)).toHaveAttribute('aria-pressed', 'true');
  await expect(star(page, first)).toHaveAccessibleName(`${facilityName(first)}を候補から外す`);
  await expect(card(page, first)).not.toHaveAttribute('aria-current', 'true');
  await expect.poll(() => storedIds(page)).toEqual([first, second]);

  await page.reload();
  await expect(star(page, first)).toHaveAttribute('aria-pressed', 'true');
  await expect(star(page, second)).toHaveAttribute('aria-pressed', 'true');
  await expect(shortlistChip(page)).toHaveAccessibleName('★ 候補のみ (2)');

  await star(page, first).click();
  await expect(star(page, first)).toHaveAttribute('aria-pressed', 'false');
  await expect.poll(() => storedIds(page)).toEqual([second]);
});

test('候補のみの表示で一覧と地図が候補だけになる', async ({ page }) => {
  const ids = [data.facilities[0].id, data.facilities[500].id, data.facilities[1000].id];
  await seedShortlist(page, ids);
  await page.goto('/?ward=kita');
  await expectFacilityPinCount(page, data.facilities.filter((f) => f.ward === 'kita').length);

  await shortlistChip(page).check();
  await expect(cards(page)).toHaveCount(ids.length);
  expect(sorted(await cardIds(page))).toEqual(sorted(ids));
  await expectFacilityPinCount(page, ids.length);
  await expect(page.getByRole('region', { name: '候補リスト' })).toContainText('候補リスト（3 / 10件）');

  await page.getByRole('button', { name: '全施設に戻る' }).click();
  await expect(shortlistChip(page)).not.toBeChecked();
  await expect(cards(page)).toHaveCount(data.facilities.filter((f) => f.ward === 'kita').length);
});

test('比較表で候補を横並びに比べ、外すと列が消える', async ({ page }) => {
  const ids = [data.facilities[0].id, data.facilities[1].id];
  await seedShortlist(page, ids);
  await page.reload();
  await shortlistChip(page).check();
  await page.getByRole('button', { name: '比較表で見る' }).click();

  const dialog = page.getByRole('dialog', { name: /候補の比較/ });
  await expect(dialog).toBeVisible();
  const table = dialog.getByRole('table');
  for (const id of ids) {
    await expect(table.getByRole('columnheader', { name: facilityName(id) })).toBeVisible();
  }
  await expect(table.getByRole('rowheader')).toHaveText(['区・施設種別', '年齢別の空き人数', '開園時間', '定員', '特別保育']);

  await dialog.getByRole('button', { name: `${facilityName(ids[0])}を候補から外す` }).click();
  await expect(table.getByRole('columnheader', { name: facilityName(ids[0]) })).toHaveCount(0);
  await expect.poll(() => storedIds(page)).toEqual([ids[1]]);

  await dialog.getByRole('button', { name: facilityName(ids[1]), exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(card(page, ids[1])).toHaveAttribute('aria-current', 'true');
});

test('共有 URL を開いても手元の候補を上書きせず、保存すると統合する', async ({ page }) => {
  const own = data.facilities[3].id;
  const shared = [data.facilities[10].id, data.facilities[20].id];
  await seedShortlist(page, [own]);
  await page.goto(`/?list=${shared.join(',')},unknown-id&age=0`);

  const bar = page.getByRole('region', { name: '候補リスト' });
  await expect(bar).toContainText('共有された候補リスト（2件）を表示中');
  await expect(cards(page)).toHaveCount(2);
  expect(sorted(await cardIds(page))).toEqual(sorted(shared));
  await expect(shortlistChip(page)).toHaveAccessibleName('共有候補 (2)');
  await expect(star(page, shared[0])).toHaveAttribute('aria-pressed', 'false');
  expect(await storedIds(page)).toEqual([own]);

  await bar.getByRole('button', { name: '自分の候補に保存' }).click();
  await expect.poll(() => new URL(page.url()).searchParams.get('list')).toBeNull();
  expect(new URL(page.url()).searchParams.get('age')).toBe('0');
  await expect.poll(() => storedIds(page)).toEqual([own, ...shared]);
  await expect(bar).toContainText('候補リスト（3 / 10件）');
  await expect(cards(page)).toHaveCount(3);
});

test('共有 URL をコピーすると候補と年齢だけの URL になる', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const ids = [data.facilities[0].id, data.facilities[1].id];
  await seedShortlist(page, ids);
  await page.goto('/?age=1&ward=kita');
  await shortlistChip(page).check();
  await page.getByRole('button', { name: '共有URLをコピー' }).click();
  await expect(page.getByRole('button', { name: 'コピーしました' })).toBeVisible();
  const copied = new URL(await page.evaluate(() => navigator.clipboard.readText()));
  expect(Object.fromEntries(copied.searchParams)).toEqual({ list: ids.join(','), age: '1' });
});

test('候補は10件までで、超えるとお知らせを出す', async ({ page }) => {
  const ids = data.facilities.slice(0, 10).map((f) => f.id);
  await seedShortlist(page, ids);
  await page.goto('/?sort=name');
  const extra = (await cardIds(page)).find((id) => id && !ids.includes(id))!;

  await star(page, extra).click();
  await expect(page.getByRole('status').filter({ hasText: '候補リストは最大10件まで登録できます。' })).toBeVisible();
  await expect(star(page, extra)).toHaveAttribute('aria-pressed', 'false');
  expect(await storedIds(page)).toEqual(ids);
});
