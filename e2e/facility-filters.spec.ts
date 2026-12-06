import { expect, test, type Page } from '@playwright/test';
import data from '../src/data/facilities.json' with { type: 'json' };
import { expandFilters, filterDrawerToggle } from './filters.ts';

const cards = (page: Page) => page.getByRole('article');
const filters = (page: Page) => page.getByRole('region', { name: '絞り込み' });
const search = (page: Page) => filters(page).getByRole('searchbox', { name: '施設名で検索' });
const detailTrigger = (page: Page) => filters(page).getByRole('button', { name: /^条件 / });
const chip = (page: Page, group: string, name: string) =>
  filters(page).getByRole('group', { name: group, exact: true }).getByRole('button', { name, exact: true });
const params = (page: Page) => Object.fromEntries(new URL(page.url()).searchParams);

const services = (facility: (typeof data.facilities)[number]): readonly string[] => facility.services;
const minutes = (time: string) => {
  const [hour, minute] = time.split(':').map(Number);
  return hour * 60 + minute;
};
const closesAtOrAfter = (weekday: string | undefined, time: string) => {
  const [start, end] = (weekday ?? '').split('〜');
  if (!start || !end) return false;
  return start === end || minutes(end) >= minutes(time);
};

test.beforeEach(async ({ context }) => {
  await context.route(/^https?:\/\/(?!localhost[:/])/, (route) => route.abort());
});

for (const [device, viewport] of [
  ['desktop', { width: 1280, height: 800 }],
  ['mobile', { width: 390, height: 844 }],
] as const) {
  test(`${device}: 施設名・開園時間・特別保育で絞り込み、再読み込みで復元し、クリアで戻す`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.goto('/');
    await expect(cards(page)).toHaveCount(data.facilities.length);

    await expandFilters(page);
    await search(page).fill('ヒマワリ　天満');
    const named = data.facilities.filter((f) =>
      ['ひまわり', '天満'].every((token) => f.name.includes(token) || f.kana.includes(token)),
    );
    expect(named.length).toBeGreaterThan(0);
    await expect(cards(page)).toHaveCount(named.length);
    await expect.poll(() => params(page)).toEqual({ q: 'ヒマワリ　天満' });

    await filters(page).getByRole('button', { name: '施設名の検索をクリア' }).click();
    await expect(search(page)).toHaveValue('');
    await expect(cards(page)).toHaveCount(data.facilities.length);
    await expect(page).toHaveURL('/');

    await expect(detailTrigger(page)).toHaveText('条件 指定なし');
    await detailTrigger(page).click();
    await chip(page, '開園時間', '19:30以降').click();
    await chip(page, '開園時間', '20:00以降').click();
    await expect(chip(page, '開園時間', '19:30以降')).toHaveAttribute('aria-pressed', 'false');
    await chip(page, '開園時間', '土曜保育あり').click();
    await chip(page, '特別保育', '延長保育').click();
    const matching = data.facilities.filter(
      (f) => closesAtOrAfter(f.hours?.weekday, '20:00') && f.hours?.saturday != null && services(f).includes('延長保育'),
    );
    expect(matching.length).toBeGreaterThan(0);
    await expect(cards(page)).toHaveCount(matching.length);
    await expect.poll(() => params(page)).toEqual({ close: '20:00', hours: 'saturday', service: 'extended' });
    await detailTrigger(page).click();
    await expect(detailTrigger(page)).toHaveText('条件 3件');

    await page.reload();
    await expect(cards(page)).toHaveCount(matching.length);
    await expandFilters(page);
    await expect(detailTrigger(page)).toHaveText('条件 3件');
    await detailTrigger(page).click();
    for (const [group, name, pressed] of [
      ['開園時間', '20:00以降', true],
      ['開園時間', '19:00以降', false],
      ['開園時間', '土曜保育あり', true],
      ['開園時間', '日祝・休日保育', false],
      ['特別保育', '延長保育', true],
      ['特別保育', '一時預かり', false],
    ] as const)
      await expect(chip(page, group, name)).toHaveAttribute('aria-pressed', String(pressed));

    await filters(page).getByRole('button', { name: '条件をクリア' }).click();
    await expect(cards(page)).toHaveCount(data.facilities.length);
    await expect(page).toHaveURL('/');
    await page.keyboard.press('Escape');
    await expect(detailTrigger(page)).toHaveText('条件 指定なし');
  });
}

test('日祝・休日保育は認可施設の休日保育と企業主導型の日祝保育を両方含む', async ({ page }) => {
  await page.goto('/?hours=holiday');
  const matching = data.facilities.filter(
    (f) => f.hours?.holiday != null || services(f).includes('休日保育') || services(f).includes('日祝保育'),
  );
  expect(new Set(matching.map((f) => f.facilityType)).has('kigyo')).toBe(true);
  expect(matching.some((f) => f.facilityType !== 'kigyo')).toBe(true);
  await expect(cards(page)).toHaveCount(matching.length);
  await expect(detailTrigger(page)).toHaveText('条件 日祝・休日保育');
});

test('mobile: 区・種別・条件などは「絞り込み」に畳まれ、適用中の条件をチップで示して1タップで解除できる', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await expect(cards(page)).toHaveCount(data.facilities.length);

  const toggle = filterDrawerToggle(page);
  const quickRow = [
    filters(page).getByRole('checkbox', { name: '空きありのみ' }),
    filters(page).getByRole('checkbox', { name: /候補のみ/ }),
    toggle,
  ];
  const collapsed = [
    search(page),
    filters(page).getByRole('button', { name: /^区 / }),
    filters(page).getByRole('button', { name: /^種別 / }),
    detailTrigger(page),
  ];
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(toggle).toHaveText('絞り込み');
  for (const control of collapsed) await expect(control).toBeHidden();
  const ageGroup = filters(page).getByRole('group', { name: '年齢', exact: true });
  await expect(ageGroup).toBeVisible();
  const ageBox = (await ageGroup.boundingBox())!;
  const ageButtons = await Promise.all((await ageGroup.getByRole('button').all()).map(async (b) => (await b.boundingBox())!));
  expect(ageButtons).toHaveLength(6);
  for (const box of ageButtons) {
    expect(Math.abs(box.y - ageButtons[0].y), '0歳〜5歳が1行に並ぶ').toBeLessThan(2);
    expect(Math.abs(box.width - ageButtons[0].width), '0歳〜5歳が等幅').toBeLessThan(1);
  }
  expect(Math.abs(ageButtons[0].x - ageBox.x), '0歳が左端に揃う').toBeLessThan(1);
  expect(Math.abs(ageButtons[5].x + ageButtons[5].width - (ageBox.x + ageBox.width)), '5歳が右端に揃う').toBeLessThan(1);
  const rowTops = await Promise.all(
    quickRow.map(
      async (control) => (await control.locator('xpath=ancestor-or-self::*[self::label or self::button][1]').boundingBox())!.y,
    ),
  );
  for (const top of rowTops) expect(Math.abs(top - rowTops[0]), '空きありのみ・候補のみ・絞り込みが1行に収まる').toBeLessThan(2);
  expect((await ageGroup.boundingBox())!.y, '年齢行が絞り込み行より上にある').toBeLessThan(rowTops[0]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);

  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  for (const control of collapsed) await expect(control).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  const drawerBox = (await page.locator(`[id="${await toggle.getAttribute('aria-controls')}"]`).boundingBox())!;
  const triggerBoxes = await Promise.all(collapsed.slice(1).map(async (control) => (await control.boundingBox())!));
  for (const box of triggerBoxes) {
    expect(Math.abs(box.y - triggerBoxes[0].y), '区・種別・条件が1行に並ぶ').toBeLessThan(2);
    expect(Math.abs(box.width - triggerBoxes[0].width), '区・種別・条件が等幅').toBeLessThan(1);
  }
  const lastTrigger = triggerBoxes.at(-1)!;
  expect(Math.abs(triggerBoxes[0].x - drawerBox.x), '区が左端に揃う').toBeLessThan(1);
  expect(Math.abs(lastTrigger.x + lastTrigger.width - (drawerBox.x + drawerBox.width)), '条件が右端に揃う').toBeLessThan(1);

  // ドロワーを閉じると開いていた選択パネルも閉じる。
  await filters(page)
    .getByRole('button', { name: /^種別 / })
    .click();
  await expect(filters(page).getByRole('group', { name: '種別', exact: true })).toBeVisible();
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(filters(page).getByRole('group', { name: '種別', exact: true })).toHaveCount(0);
  for (const control of collapsed) await expect(control).toBeHidden();

  await page.goto('/?q=保育&type=nursery&close=20:00');
  const active = filters(page).getByRole('list', { name: '適用中の絞り込み' });
  await expect(toggle).toHaveText(/^絞り込み3/);
  await expect(active.getByRole('button')).toHaveText(['検索: 保育×', '種別: 保育所×', '条件: 20:00以降×']);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);

  await active.getByRole('button', { name: '種別の絞り込みを解除' }).click();
  await expect.poll(() => params(page)).toEqual({ q: '保育', close: '20:00' });
  await expect(toggle).toHaveText(/^絞り込み2/);
  await active.getByRole('button', { name: '施設名の検索を解除' }).click();
  await active.getByRole('button', { name: '条件の絞り込みを解除' }).click();
  await expect(page).toHaveURL('/');
  await expect(active).toHaveCount(0);
  await expect(toggle).toHaveText('絞り込み');
  await expect(cards(page)).toHaveCount(data.facilities.length);

  // 開いている間は各コントロール自体が見えるので、チップの一覧は出さない。
  await page.goto('/?type=nursery');
  await expect(active.getByRole('button')).toHaveText(['種別: 保育所×']);
  await toggle.click();
  await expect(active).toHaveCount(0);
  await expect(filters(page).getByRole('button', { name: /^種別 / })).toHaveText('種別 保育所');

  // 長い検索語でもチップは省略表示になり、横スクロールを生まない。
  await page.goto(`/?q=${'ほいくえん'.repeat(20)}`);
  await expect(active.getByRole('button', { name: '施設名の検索を解除' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

test('desktop: 「絞り込み」ボタンと適用中チップは出さず、すべてのコントロールを並べる', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/?type=nursery');
  await expect(filterDrawerToggle(page)).toBeHidden();
  await expect(filters(page).getByRole('list', { name: '適用中の絞り込み' })).toBeHidden();
  for (const control of [
    search(page),
    filters(page).getByRole('button', { name: /^区 / }),
    filters(page).getByRole('button', { name: /^種別 / }),
    detailTrigger(page),
    filters(page).getByRole('checkbox', { name: '空きありのみ' }),
  ])
    await expect(control).toBeVisible();
});
