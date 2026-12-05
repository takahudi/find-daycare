import { expect, test, type Page } from '@playwright/test';
import data from '../src/data/facilities.json' with { type: 'json' };
import { isNewlyOpen, vacancyChange, vacancyTrend } from '../src/lib/vacancy-history.ts';

const filters = (page: Page) => page.getByRole('region', { name: '絞り込み' });
const cards = (page: Page) => page.getByRole('article');
const card = (page: Page, id: string) => page.locator(`article[data-facility-id="${id}"]`);
const newlyOpenToggle = (page: Page) => filters(page).getByRole('checkbox', { name: '新規空きのみ' });
const params = (page: Page) => Object.fromEntries(new URL(page.url()).searchParams);
const monthOf = (facility: (typeof data.facilities)[number]) =>
  data.wards.find((w) => w.id === facility.ward)!.admissionDate.slice(0, 7);
const shortMonth = (month: string) => `${Number(month.slice(5, 7))}月`;

const increased = data.facilities.find((f) => vacancyChange(f, []).kind === 'increased')!;
const decreased = data.facilities.find((f) => vacancyChange(f, []).kind === 'decreased')!;
const newlyOpen = data.facilities.filter((f) => isNewlyOpen(f, []));
const newlyOpenAt0 = data.facilities.filter((f) => isNewlyOpen(f, [0]));

test.beforeEach(async ({ context }) => {
  await context.route(/^https?:\/\/(?!localhost[:/])/, (route) => route.abort());
});

test('施設カードに前月比と月ごとの推移を出す', async ({ page }) => {
  for (const f of [increased, decreased]) expect(f).toBeDefined();
  await page.goto('/');
  await expect(cards(page)).toHaveCount(data.facilities.length);

  const up = vacancyChange(increased, []);
  const down = vacancyChange(decreased, []);
  if (up.kind !== 'increased' || down.kind !== 'decreased') throw new Error('増加・減少した施設が必要です');
  await expect(card(page, increased.id)).toContainText(`前月比 +${up.delta}`);
  await expect(card(page, decreased.id)).toContainText(`前月比 ${down.delta}`);
  const trend = vacancyTrend(increased, [], monthOf(increased))
    .map((p) => `${shortMonth(p.month)} ${p.count}人`)
    .join(' → ');
  await expect(card(page, increased.id)).toContainText(`推移 ${trend}`);
});

test('新規空きのみで前月0人から空きが出た施設に絞り込み、年齢クラスにも従い、URLから復元する', async ({ page }) => {
  expect(newlyOpen.length).toBeGreaterThan(0);
  expect(newlyOpenAt0.length).toBeGreaterThan(0);
  expect(newlyOpenAt0.map((f) => f.id)).not.toEqual(newlyOpen.map((f) => f.id));
  await page.goto('/');
  await expect(cards(page)).toHaveCount(data.facilities.length);

  await newlyOpenToggle(page).check();
  await expect(cards(page)).toHaveCount(newlyOpen.length);
  await expect.poll(() => params(page)).toEqual({ new: '1' });
  await expect(cards(page).first()).toContainText('新規空き +');

  await filters(page).getByRole('group', { name: '年齢', exact: true }).getByRole('button', { name: '0歳', exact: true }).click();
  await expect(cards(page)).toHaveCount(newlyOpenAt0.length);
  await expect.poll(() => params(page)).toEqual({ new: '1', age: '0' });
  await expect(cards(page).first()).toContainText('0歳新規空き +');
  await expect(cards(page).first()).toContainText('推移（0歳）');

  await page.reload();
  await expect(newlyOpenToggle(page)).toBeChecked();
  await expect(cards(page)).toHaveCount(newlyOpenAt0.length);

  await newlyOpenToggle(page).uncheck();
  await expect.poll(() => params(page)).toEqual({ age: '0' });
});

test('施設ページに空き人数の推移の表を古い月から出す', async ({ page }) => {
  await page.goto(`/facility/${encodeURIComponent(increased.id)}/`);
  const table = page.getByRole('table', { name: '空き人数の推移' });
  await expect(table).toBeVisible();
  const months = vacancyTrend(increased, [], monthOf(increased)).map((p) => p.month);
  const rowHeaders = table.locator('tbody th');
  await expect(rowHeaders).toHaveText(months.map((m) => `${m.slice(0, 4)}年${shortMonth(m)}`));
  await expect(page.getByRole('list', { name: '概要' })).toContainText(`前月比 +`);
});
