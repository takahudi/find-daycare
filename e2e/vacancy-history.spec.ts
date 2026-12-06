import { expect, test, type Page } from '@playwright/test';
import data from '../src/data/facilities.json' with { type: 'json' };
import { vacancyChange, vacancyTrend } from '../src/lib/vacancy-history.ts';

const cards = (page: Page) => page.getByRole('article');
const card = (page: Page, id: string) => page.locator(`article[data-facility-id="${id}"]`);
const monthOf = (facility: (typeof data.facilities)[number]) =>
  data.wards.find((w) => w.id === facility.ward)!.admissionDate.slice(0, 7);
const shortMonth = (month: string) => `${Number(month.slice(5, 7))}月`;

const increased = data.facilities.find((f) => vacancyChange(f, []).kind === 'increased')!;
const decreased = data.facilities.find((f) => vacancyChange(f, []).kind === 'decreased')!;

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

test('施設ページに空き人数の推移の表を古い月から出す', async ({ page }) => {
  await page.goto(`/facility/${encodeURIComponent(increased.id)}/`);
  const table = page.getByRole('table', { name: '空き人数の推移' });
  await expect(table).toBeVisible();
  const months = vacancyTrend(increased, [], monthOf(increased)).map((p) => p.month);
  const rowHeaders = table.locator('tbody th');
  await expect(rowHeaders).toHaveText(months.map((m) => `${m.slice(0, 4)}年${shortMonth(m)}`));
  await expect(page.getByRole('list', { name: '概要' })).toContainText(`前月比 +`);
});
