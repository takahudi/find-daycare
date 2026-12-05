import { expect, test, type Page } from '@playwright/test';
import data from '../src/data/facilities.json' with { type: 'json' };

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
