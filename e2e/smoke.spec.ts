import { expectFacilityPinCount, renderedPins } from './map.ts';
import { expect, test, type Page } from '@playwright/test';
import { viewToggle, openVisibleUnlicensedPopup, expectPinShapes, mapAxe, mapContrastSummary } from './map.ts';
import data from '../src/data/facilities.json' with { type: 'json' };
import { expandFilters } from './filters.ts';
import { facilityTypeBadges } from '../src/lib/facility-labels.ts';
import { FacilityTypeSchema } from '../src/schema.ts';
import { parse } from 'valibot';

function parseCsp(header: string) {
  const directives = new Map<string, Set<string>>();
  for (const directive of header.split(';').filter((value) => value.trim())) {
    const [name, ...sources] = directive.trim().split(/\s+/);
    const normalizedName = name.toLowerCase();
    expect(directives.has(normalizedName), `CSP directive の重複: ${normalizedName}`).toBe(false);
    directives.set(normalizedName, new Set(sources));
  }
  return directives;
}

const expectedCsp = {
  'default-src': ["'self'"],
  'script-src': ["'self'", 'https://static.cloudflareinsights.com'],
  'style-src': ["'self'"],
  'connect-src': ["'self'", 'https://msearch.gsi.go.jp', 'https://cloudflareinsights.com'],
  'img-src': ["'self'", 'data:'],
  'worker-src': ["'self'"],
  'font-src': ["'self'"],
  'object-src': ["'none'"],
  'base-uri': ["'none'"],
  'form-action': ["'self'"],
  'frame-ancestors': ["'none'"],
};

const violationsByPage = new WeakMap<Page, string[]>();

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
  // 住所検索以外に外部への通信が紛れ込まないように遮断する
  await page.route(/^https?:\/\/(?!localhost[:/])/, (route) => route.abort());
  await page.goto('/');
});

test('トップページを開き、空き情報と出典の詳細を開閉できる', async ({ page }) => {
  await expect(page).toHaveTitle(/^大阪市の保育園 空き状況マップ｜全24区・[\d,]+施設の0〜5歳クラス別空き人数$/);
  await expect(page.getByText('空き情報：', { exact: false })).toBeVisible();
  await expect(page.getByRole('heading', { level: 1 })).toContainText('空き状況マップ');

  const infoButton = page.getByRole('banner').getByRole('button', { name: /空き情報と出典の詳細/ });
  await expect(infoButton).toHaveAttribute('aria-expanded', 'false');
  await infoButton.click();
  await expect(infoButton).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByRole('banner').getByText('出典：大阪市・各区役所', { exact: true })).toBeVisible();

  await page.keyboard.press('Escape');
  await expect(infoButton).toHaveAttribute('aria-expanded', 'false');
  await expect(infoButton).toBeFocused();
});

test('施設のカードが表示される', async ({ page }) => {
  const cards = page.getByRole('region', { name: '施設一覧' }).getByRole('article');
  // 未出現時の可視性診断が全カードの描画を強制しないよう、先に件数で待つ。
  await expect(cards.first()).toHaveCount(1);
  await expect(cards.first()).toBeVisible();
  expect(await cards.count()).toBeGreaterThan(0);
});

test('施設名のボタンからキーボードでカードを選択できる', async ({ page }) => {
  const card = page.getByRole('region', { name: '施設一覧' }).getByRole('article').first();
  const select = card.getByRole('heading', { level: 2 }).getByRole('button');
  await select.focus();
  await page.keyboard.press('Enter');
  await expect(card).toHaveAttribute('aria-current', 'true');
});

test('クラス年齢を選ぶと、その年齢を受け入れる施設と空きのある施設の件数に絞られる', async ({ page }) => {
  const { facilities } = data;
  const hasOpening = (f: { vacancies: (number | null)[] }, ages: number[]) => ages.some((a) => (f.vacancies[a] ?? 0) > 0);
  const acceptingZero = facilities.filter((f) => f.vacancies[0] !== null);
  const summary = page.getByText(/件中.*に空きあり/);
  const chip = page.getByRole('region', { name: '絞り込み' }).getByRole('button', { name: '0歳', exact: true });

  await expect(summary).toHaveText(
    `${facilities.length}件中 ${facilities.filter((f) => hasOpening(f, [0, 1, 2, 3, 4, 5])).length}件に空きあり`,
  );

  await chip.click();

  await expect(chip).toHaveAttribute('aria-pressed', 'true');
  await expect(summary).toHaveText(
    `${acceptingZero.length}件中 ${acceptingZero.filter((f) => hasOpening(f, [0])).length}件に空きあり（0歳クラス）`,
  );
});

test('区の選択は折りたたまれ、展開して選択クリアと全区選択ができる', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const filters = page.getByRole('region', { name: '絞り込み' });
  const trigger = filters.getByRole('button', { name: /^区 / });
  const cards = page.getByRole('region', { name: '施設一覧' }).getByRole('article');
  await expandFilters(page);

  await expect(trigger).toHaveAttribute('aria-expanded', 'false');
  await expect(trigger).toHaveText('区 すべて');
  await expect(page.getByRole('group', { name: '区', exact: true })).toHaveCount(0);

  const list = page.getByRole('region', { name: '施設一覧' });
  const listBefore = (await list.boundingBox())!;

  await trigger.click();
  await expect(trigger).toHaveAttribute('aria-expanded', 'true');
  const wards = page.getByRole('group', { name: '区', exact: true });
  await expect(wards).toBeVisible();
  const listWhileOpen = (await list.boundingBox())!;
  expect(Math.abs(listWhileOpen.y - listBefore.y), '区の選択パネルを開いても一覧が下に押し下げられない').toBeLessThan(1);

  const selectAll = filters.getByRole('button', { name: '全区を選択', exact: true });
  const clearAll = filters.getByRole('button', { name: '選択をクリア', exact: true });
  await expect(selectAll).toBeDisabled();
  await expect(clearAll).toBeEnabled();

  await clearAll.click();
  await expect(trigger).toHaveText('区 未選択');
  await expect(clearAll).toBeDisabled();
  await expect(selectAll).toBeEnabled();
  await expect(cards).toHaveCount(0);

  const [first, second, third] = data.wards;
  await wards.getByRole('button', { name: first.name, exact: true }).click();
  await expect(trigger).toHaveText(`区 ${first.name}`);
  await expect(cards).toHaveCount(data.facilities.filter((f) => f.ward === first.id).length);

  await wards.getByRole('button', { name: second.name, exact: true }).click();
  await expect(trigger).toHaveText(`区 ${first.name}・${second.name}`);

  await wards.getByRole('button', { name: third.name, exact: true }).click();
  await expect(trigger).toHaveText(`区 ${first.name} ほか2区`);

  await selectAll.click();
  await expect(trigger).toHaveText('区 すべて');
  await expect(cards).toHaveCount(data.facilities.length);
  await expect(page).toHaveURL('/');

  await page.keyboard.press('Escape');
  await expect(trigger).toHaveAttribute('aria-expanded', 'false');
  await expect(wards).toHaveCount(0);
  await expect(trigger).toBeFocused();
});

test('地図と施設のピンが表示される', async ({ page }) => {
  const map = page.locator('section[aria-label="地図"]');
  await expect(map).toBeVisible();
  await expectFacilityPinCount(page, data.facilities.length);
  await expect(map.locator('canvas.maplibregl-canvas')).toBeVisible();
  await expect(map.locator('canvas.maplibregl-canvas')).toHaveAccessibleDescription(/施設一覧から施設を選んでください/);
});

test('デスクトップで地図のピンを選ぶと画面外の対応カードまで一覧がスクロールする', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const list = page.getByRole('region', { name: '施設一覧', exact: true });
  const cards = list.getByRole('article');
  await expect(cards).toHaveCount(data.facilities.length);
  await list.evaluate((node) => {
    node.scrollTop = node.scrollHeight;
  });
  const before = await list.evaluate((node) => ({
    scrollTop: node.scrollTop,
    top: node.getBoundingClientRect().top,
    bottom: node.getBoundingClientRect().bottom,
  }));
  expect(before.scrollTop).toBeGreaterThan(0);
  const offscreenIds = await cards.evaluateAll(
    (nodes, bounds) =>
      nodes
        .filter((node) => {
          const box = node.getBoundingClientRect();
          return box.bottom <= bounds.top || box.top >= bounds.bottom;
        })
        .map((node) => node.getAttribute('data-facility-id')),
    before,
  );

  await openVisibleUnlicensedPopup(page);

  const selected = list.locator('article[aria-current="true"]');
  await expect(selected).toHaveCount(1);
  expect(offscreenIds, '選んだピンに対応するカードは操作前に一覧の表示範囲外にある').toContain(
    await selected.getAttribute('data-facility-id'),
  );
  // 一覧の端に揃えると、環境によっては1px未満だけ表示外になる（CI で 0.9993）
  await expect(selected).toBeInViewport({ ratio: 0.99 });
  await expect.poll(() => list.evaluate((node) => node.scrollTop)).toBeLessThan(before.scrollTop);
});

test('住所を検索すると、フォームを折りたたんでその住所からの距離で施設を表示する', async ({ page }) => {
  const address = '大阪市北区中之島1-3-20';
  await page.route('https://msearch.gsi.go.jp/**', (route) =>
    route.fulfill({
      json: [{ geometry: { coordinates: [135.5023, 34.6937] }, properties: { title: address } }],
    }),
  );

  await page.getByRole('searchbox', { name: '自宅の住所' }).fill(address);
  await page.getByRole('banner').getByRole('button', { name: '近い順に並べる' }).click();

  await expect(page.getByRole('searchbox', { name: '自宅の住所' })).toHaveCount(0);
  await expect(page.getByRole('status')).toHaveText([/北区中之島1-3-20/]);
  await expect(page.getByRole('status')).toHaveText([/からの直線距離/]);
  await expect(page.getByRole('region', { name: '施設一覧' }).getByRole('article').first()).toContainText('自宅から');

  await page.getByRole('banner').getByRole('button', { name: '変更', exact: true }).click();
  await expect(page.getByRole('searchbox', { name: '自宅の住所' })).toBeFocused();
  await page.getByRole('banner').getByRole('button', { name: 'キャンセル', exact: true }).click();
  await expect(page.getByRole('searchbox', { name: '自宅の住所' })).toHaveCount(0);
});

test.afterEach(async ({ page }) => {
  expect(violationsByPage.get(page), '読み込みと操作の間に CSP 違反がない').toEqual([]);
});

for (const path of ['/', '/?a=b']) {
  test(`${path} はセキュリティヘッダー付きでアプリを表示する`, async ({ page }) => {
    const response = await page.goto(path);

    expect(response?.status()).toBe(200);
    expect(response?.headers()).toMatchObject({
      'x-content-type-options': 'nosniff',
      'referrer-policy': 'no-referrer',
      'cross-origin-opener-policy': 'same-origin',
    });
    const csp = response?.headers()['content-security-policy'];
    expect(csp).toBeDefined();
    const directives = parseCsp(csp ?? '');
    expect(directives).toEqual(new Map(Object.entries(expectedCsp).map(([name, sources]) => [name, new Set(sources)])));
    const permissionsPolicy = response?.headers()['permissions-policy'];
    expect(permissionsPolicy).toBeDefined();
    expect(permissionsPolicy).toContain('geolocation=(self)');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('空き状況マップ');
    await expect(page.getByRole('region', { name: '施設一覧' }).getByRole('article').first()).toHaveCount(1);
    await expect(page.getByRole('region', { name: '施設一覧' }).getByRole('article').first()).toBeVisible();
  });
}

test('/wrangler.json は生成ファイルを公開せず404を返す', async ({ request }) => {
  const response = await request.get('/wrangler.json');

  expect(response.status()).toBe(404);
});

test('施設種別の選択肢を保ち、企業主導型と認可外を別のバッジで表示する', async ({ page }) => {
  const filters = page.getByRole('region', { name: '絞り込み' });
  const typeTrigger = filters.getByRole('button', { name: /^種別 / });
  await expect(typeTrigger).toHaveAttribute('aria-expanded', 'false');
  await expect(typeTrigger).toHaveText('種別 すべて');
  await expect(page.getByRole('group', { name: '種別', exact: true })).toHaveCount(0);

  await typeTrigger.click();
  await expect(typeTrigger).toHaveAttribute('aria-expanded', 'true');
  const typeGroup = page.getByRole('group', { name: '種別', exact: true });
  const chips = typeGroup.getByRole('button');
  await expect(chips).toHaveText(['保育所', '認定こども園', '地域型保育（0〜2歳）', '企業主導型']);
  const cards = page.getByRole('region', { name: '施設一覧' }).getByRole('article');
  await expect(cards).toHaveCount(data.facilities.length);
  for (const [type, color] of [
    ['nursery', 'rgb(227, 239, 250)'],
    ['kodomoen', 'rgb(251, 230, 238)'],
    ['community', 'rgb(239, 233, 250)'],
    ['kigyo', 'rgb(252, 240, 221)'],
  ] as const) {
    const facility = representativeFacility(type, (f) => f.facilityType === type);
    const { primaryLabel } = facilityTypeBadges(type, facility.detailType);
    await expect(
      facilityCard(page, facility).getByRole('list', { name: '分類' }).getByText(primaryLabel, { exact: true }),
    ).toHaveCSS('background-color', color);
  }
  for (const label of ['保育所', '認定こども園', '地域型保育（0〜2歳）']) {
    await typeGroup.getByRole('button', { name: label, exact: true }).click();
  }
  await expect(typeTrigger).toHaveText('種別 企業主導型');
  const kigyoCount = data.facilities.filter((facility) => facility.facilityType === 'kigyo').length;
  await expect(cards).toHaveCount(kigyoCount);
  await expect(cards.first().getByRole('list', { name: '分類' }).getByRole('listitem')).toHaveText([
    /.+区/,
    '企業主導型',
    '認可外',
  ]);
  await expect(
    cards
      .first()
      .getByText('認可外保育施設です。申込みは区役所ではなく施設との直接契約です（空き人数は地域枠）。', { exact: true }),
  ).toBeVisible();
  await expectPinShapes(page, 'unlicensed');
  await expect
    .poll(async () => (await renderedPins(page)).filter((p) => p.face.kind === 'facility' && p.face.shape === 'square').length)
    .toBe(kigyoCount);
  await expect(page.getByRole('group', { name: '地図の凡例' })).toContainText('認可外');
  await typeGroup.getByRole('button', { name: '企業主導型', exact: true }).click();
  await expect(typeTrigger).toHaveText('種別 未選択');
  await typeGroup.getByRole('button', { name: '保育所', exact: true }).click();
  await expect(typeTrigger).toHaveText('種別 保育所');
  await expect(cards).toHaveCount(data.facilities.filter((facility) => facility.facilityType === 'nursery').length);
  await expect(
    cards
      .first()
      .getByRole('list', { name: '分類' })
      .getByRole('listitem')
      .filter({ hasText: /^保育所$/ }),
  ).toHaveCount(1);
  await expect(
    cards
      .first()
      .getByRole('list', { name: '分類' })
      .getByRole('listitem')
      .filter({ hasText: /^認可外$/ }),
  ).toHaveCount(0);
  await expect(cards.first().getByText(/^認可外保育施設です。/)).toHaveCount(0);
  await expectPinShapes(page, 'licensed');
  await expect
    .poll(async () => (await renderedPins(page)).filter((p) => p.face.kind === 'facility' && p.face.shape === 'square').length)
    .toBe(0);
  await filters.getByRole('button', { name: 'すべて選択', exact: true }).click();
  await expect(typeTrigger).toHaveText('種別 すべて');
  await page.keyboard.press('Escape');
  await expect(typeTrigger).toHaveAttribute('aria-expanded', 'false');
  await expect(typeTrigger).toBeFocused();
});

test('モバイルの地図タブで企業主導型のポップアップに認可外と表示する', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const filters = page.getByRole('region', { name: '絞り込み' });
  const typeTrigger = filters.getByRole('button', { name: /^種別 / });
  await expandFilters(page);
  await typeTrigger.click();
  for (const label of ['保育所', '認定こども園', '地域型保育（0〜2歳）']) {
    await page.getByRole('group', { name: '種別', exact: true }).getByRole('button', { name: label, exact: true }).click();
  }
  await typeTrigger.click();
  await viewToggle(page).getByRole('button', { name: '地図', exact: true }).click();
  const map = page.locator('section[aria-label="地図"]');
  await map.scrollIntoViewIfNeeded();
  await openVisibleUnlicensedPopup(page);
  await expect(viewToggle(page).getByRole('button', { name: '地図', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('region', { name: '施設一覧' })).toBeHidden();
  await expect(map.getByRole('group', { name: '施設の詳細' })).toBeVisible();
  await expect(map.getByRole('group', { name: '施設の詳細' }).getByText(/.+区 ・ 企業主導型 ・ 認可外/)).toBeVisible();
});

type TestFacility = (typeof data.facilities)[number];

const facilityNameCounts = new Map<string, number>();
for (const facility of data.facilities) {
  facilityNameCounts.set(facility.name, (facilityNameCounts.get(facility.name) ?? 0) + 1);
}

function representativeFacility(state: string, predicate: (facility: TestFacility) => boolean) {
  const facility = data.facilities.find((f) => facilityNameCounts.get(f.name) === 1 && predicate(f));
  expect(facility, `全市のデータに「${state}」で、施設名が全市で一意の代表施設がありません`).toBeDefined();
  return facility!;
}

function facilityCard(page: Page, facility: TestFacility) {
  const name = facility.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return page.getByRole('article', { name: new RegExp(`^(?:\\d+\\s*)?${name}$`) });
}

function accessibilityRepresentatives() {
  const pick = (state: string, predicate: (facility: TestFacility) => boolean) =>
    representativeFacility(
      `${state}、0・1歳のいずれか受入れ可能`,
      (f) => (f.vacancies[0] !== null || f.vacancies[1] !== null) && predicate(f),
    );
  const shared = pick('共有枠', (f) => f.sharedVacancy !== null);
  const open = pick('共有枠以外の空きありセル', (f) =>
    f.vacancies.some((v, age) => v !== null && v > 0 && !f.sharedVacancy?.ages.includes(age)),
  );
  const ineligible = pick('受入れ対象外セル', (f) => f.vacancies.some((v) => v === null));
  const full = pick('空きなしセル', (f) => f.vacancies.some((v) => v === 0));
  const facilities = [
    ...new Set([
      ...['nursery', 'kodomoen', 'community', 'kigyo'].map((type) => pick(`施設種別 ${type}`, (f) => f.facilityType === type)),
      ...['licensed', 'unlicensed'].map((licensing) => pick(`認可区分 ${licensing}`, (f) => f.licensing === licensing)),
      shared,
      open,
      ineligible,
      full,
      pick('所有区分・詳細種別のバッジ', (f) =>
        Boolean(f.ownership || facilityTypeBadges(parse(FacilityTypeSchema, f.facilityType), f.detailType).detailLabel),
      ),
      pick('備考', (f) => Boolean(f.note)),
      pick('サービスのタグ', (f) => f.services.length > 0),
      pick('公式サイトへのリンク', (f) => Boolean(f.website)),
      pick('PDF へのリンク', (f) => Boolean(f.infoPdfUrl)),
    ]),
  ];
  return { shared, open, ineligible, full, facilities };
}

async function representativeScope(page: Page, facilities: TestFacility[]) {
  const selectors = [
    'header:has(h1)',
    '[aria-label="絞り込み"]',
    '[aria-label="表示切替"]',
    '[aria-label="施設一覧"] > div:first-child',
    '[aria-label="施設一覧"] > footer',
    'section[aria-label="地図"]',
  ];
  for (const facility of facilities) {
    await expect(facilityCard(page, facility)).toHaveAttribute('data-facility-id', facility.id);
    selectors.push(`article[data-facility-id="${facility.id}"]`);
  }
  for (const selector of selectors) await expect(page.locator(selector)).toHaveCount(1);
  return selectors;
}

async function filterToRepresentativeWards(page: Page, facilities: TestFacility[]) {
  const filters = page.getByRole('region', { name: '絞り込み' });
  const trigger = filters.getByRole('button', { name: /^区 / });
  await expandFilters(page);
  await trigger.click();
  await filters.getByRole('button', { name: '選択をクリア', exact: true }).click();
  const wards = page.getByRole('group', { name: '区', exact: true });
  const selected = new Set(facilities.map((f) => f.ward));
  for (const ward of data.wards.filter((w) => selected.has(w.id))) {
    await wards.getByRole('button', { name: ward.name, exact: true }).click();
  }
  await trigger.click();
}

test('地図ピンが空き人数と空きなしの見た目を持つ', async ({ page }) => {
  const open = representativeFacility(
    '認可施設の空きありピン',
    (f) => f.licensing === 'licensed' && f.vacancies.some((v) => (v ?? 0) > 0),
  );
  const full = representativeFacility(
    '認可施設の空きなしピン',
    (f) => f.licensing === 'licensed' && f.vacancies.every((v) => (v ?? 0) === 0),
  );
  const count =
    open.vacancies.reduce<number>((sum, value, age) => sum + (open.sharedVacancy?.ages.includes(age) ? 0 : (value ?? 0)), 0) +
    (open.sharedVacancy?.count ?? 0);
  await expectFacilityPinCount(page, data.facilities.length);
  const pins = await renderedPins(page);
  expect(pins.find((pin) => pin.key === open.id)!.face).toMatchObject({ vacancy: count, shape: 'circle' });
  expect(pins.find((pin) => pin.key === full.id)!.face).toMatchObject({ vacancy: 0, shape: 'circle' });
});

test('種別名を含む詳細区分は、種別のバッジを重ねずに1つだけ表示する', async ({ page }) => {
  const facility = representativeFacility('幼保連携型認定こども園', (f) => f.detailType === '幼保連携型認定こども園');
  const badges = facilityCard(page, facility).getByRole('list', { name: '分類' }).getByRole('listitem');
  await expect(badges.filter({ hasText: /^幼保連携型認定こども園$/ })).toHaveCount(1);
  await expect(badges.filter({ hasText: /^認定こども園$/ })).toHaveCount(0);
});

test('施設カードは要点だけを表示し、詳細ボタンで住所・電話・外部リンクを開閉できる', async ({ page }) => {
  const facility = representativeFacility(
    '開園時間・定員・公式サイトあり',
    (f) => f.hours !== null && f.capacity !== null && f.website !== null,
  );
  const card = facilityCard(page, facility);
  const toggle = card.getByRole('button', { name: /^詳細を/ });
  const phone = card.getByRole('link', { name: facility.phone, exact: true });
  const googleMaps = card.getByRole('link', { name: 'Googleマップ ↗', exact: true });

  await card.scrollIntoViewIfNeeded();
  await expect(card.getByRole('button', { name: '地図で見る' })).toBeVisible();
  await expect(card).toContainText(`開園平日 ${facility.hours!.weekday}`);
  await expect(toggle).toHaveText('詳細を見る');
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(card.getByText(facility.address)).toHaveCount(0);
  await expect(phone).toHaveCount(0);
  await expect(googleMaps).toHaveCount(0);

  await toggle.click();
  await expect(toggle).toHaveText('詳細を閉じる');
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(card).not.toHaveAttribute('aria-current', 'true');
  await expect(card.getByText(facility.address)).toBeVisible();
  await expect(card).toContainText(`定員${facility.capacity!.total}人`);
  await expect(phone).toHaveAttribute('href', `tel:${facility.phone}`);
  await expect(card.getByRole('link', { name: '公式サイト ↗', exact: true })).toHaveAttribute('href', facility.website!);
  await expect(googleMaps).toBeVisible();
  const controls = await toggle.getAttribute('aria-controls');
  expect(controls).toBeTruthy();
  await expect(card.locator(`[id="${controls}"]`)).toBeVisible();

  await toggle.click();
  await expect(toggle).toHaveText('詳細を見る');
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(toggle).not.toHaveAttribute('aria-controls');
  await expect(googleMaps).toHaveCount(0);
});

type AccessibilityRepresentatives = ReturnType<typeof accessibilityRepresentatives>;

const representativeCardScope = (page: Page, reps: AccessibilityRepresentatives) => representativeScope(page, reps.facilities);

const accessibilityStates: {
  name: string;
  viewport: { width: number; height: number };
  fullPage: boolean;
  setup: (page: Page, reps: AccessibilityRepresentatives) => Promise<void>;
  scope: (page: Page, reps: AccessibilityRepresentatives) => Promise<string[]>;
}[] = [
  {
    name: 'デスクトップの初期表示',
    viewport: { width: 1280, height: 800 },
    fullPage: false,
    setup: async (page) => {
      await expect(page.getByRole('article')).toHaveCount(data.facilities.length);
    },
    scope: representativeCardScope,
  },
  {
    name: 'モバイルのリスト表示',
    viewport: { width: 390, height: 844 },
    fullPage: false,
    setup: async (page) => {
      await expect(page.getByRole('article')).toHaveCount(data.facilities.length);
      await expect(viewToggle(page).getByRole('button', { name: 'リスト', exact: true })).toHaveAttribute('aria-pressed', 'true');
    },
    scope: representativeCardScope,
  },
  {
    name: 'モバイルで区の選択パネルを展開した表示',
    viewport: { width: 390, height: 844 },
    fullPage: false,
    setup: async (page, { facilities }) => {
      await filterToRepresentativeWards(page, facilities);
      await page.getByRole('region', { name: '絞り込み' }).getByRole('button', { name: /^区 / }).click();
      await expect(page.getByRole('group', { name: '区', exact: true })).toBeVisible();
    },
    scope: representativeCardScope,
  },
  {
    name: 'モバイルで種別の選択パネルを展開した表示',
    viewport: { width: 390, height: 844 },
    fullPage: false,
    setup: async (page, { facilities }) => {
      await filterToRepresentativeWards(page, facilities);
      await page
        .getByRole('region', { name: '絞り込み' })
        .getByRole('button', { name: /^種別 / })
        .click();
      await expect(page.getByRole('group', { name: '種別', exact: true })).toBeVisible();
    },
    scope: representativeCardScope,
  },
  {
    name: 'モバイルで施設カードの詳細を展開した表示',
    viewport: { width: 390, height: 844 },
    fullPage: false,
    setup: async (page, { facilities }) => {
      await filterToRepresentativeWards(page, facilities);
      for (const facility of facilities) {
        const toggle = facilityCard(page, facility).getByRole('button', { name: '詳細を見る', exact: true });
        await toggle.click();
        await expect(facilityCard(page, facility).getByRole('button', { name: '詳細を閉じる', exact: true })).toHaveAttribute(
          'aria-expanded',
          'true',
        );
      }
    },
    scope: representativeCardScope,
  },
  {
    name: 'モバイルで施設名を入力し、条件パネルで時間と特別保育を選んだ表示',
    viewport: { width: 390, height: 844 },
    fullPage: false,
    setup: async (page, { facilities }) => {
      await filterToRepresentativeWards(page, facilities);
      const filters = page.getByRole('region', { name: '絞り込み' });
      await filters.getByRole('searchbox', { name: '施設名で検索' }).fill('保育');
      await filters.getByRole('button', { name: /^条件 / }).click();
      await filters.getByRole('button', { name: '19:00以降', exact: true }).click();
      await filters.getByRole('button', { name: '延長保育', exact: true }).click();
      await expect(page.getByRole('group', { name: '特別保育', exact: true })).toBeVisible();
    },
    scope: async () => ['[aria-label="絞り込み"]'],
  },
  {
    name: 'モバイルで空き情報の詳細と自宅設定済みバーを表示',
    viewport: { width: 390, height: 844 },
    fullPage: false,
    setup: async (page, { facilities }) => {
      await filterToRepresentativeWards(page, facilities);
      const address = '大阪府大阪市東成区中道四丁目';
      await page.route('https://msearch.gsi.go.jp/**', (route) =>
        route.fulfill({ json: [{ geometry: { coordinates: [135.535, 34.675] }, properties: { title: address } }] }),
      );
      await page.getByRole('banner').getByRole('button', { name: '自宅を設定して距離順に表示' }).click();
      await page.getByRole('searchbox', { name: '自宅の住所' }).fill(address);
      await page.getByRole('banner').getByRole('button', { name: '近い順に並べる' }).click();
      await expect(page.getByRole('status')).toHaveText([/東成区中道四丁目/]);
      await page
        .getByRole('banner')
        .getByRole('button', { name: /空き情報と出典の詳細/ })
        .click();
      await expect(page.getByRole('banner').getByText('出典：大阪市・各区役所', { exact: true })).toBeVisible();
    },
    scope: representativeCardScope,
  },
  {
    name: 'モバイルの地図で施設の詳細を表示',
    viewport: { width: 390, height: 844 },
    fullPage: true,
    setup: async (page) => {
      const typeTrigger = page.getByRole('region', { name: '絞り込み' }).getByRole('button', { name: /^種別 / });
      await expandFilters(page);
      await typeTrigger.click();
      for (const label of ['保育所', '認定こども園', '地域型保育（0〜2歳）']) {
        await page.getByRole('group', { name: '種別', exact: true }).getByRole('button', { name: label, exact: true }).click();
      }
      await typeTrigger.click();
      await viewToggle(page).getByRole('button', { name: '地図', exact: true }).click();
      const map = page.locator('section[aria-label="地図"]');
      await map.scrollIntoViewIfNeeded();
      await openVisibleUnlicensedPopup(page);
      await expect(map.getByRole('group', { name: '施設の詳細' })).toBeVisible();
    },
    scope: async () => [],
  },
  {
    name: 'モバイルで地図から選んだ施設をリスト先頭にピン留めした表示',
    viewport: { width: 390, height: 844 },
    fullPage: false,
    setup: async (page) => {
      const typeTrigger = page.getByRole('region', { name: '絞り込み' }).getByRole('button', { name: /^種別 / });
      await expandFilters(page);
      await typeTrigger.click();
      for (const label of ['保育所', '認定こども園', '地域型保育（0〜2歳）']) {
        await page.getByRole('group', { name: '種別', exact: true }).getByRole('button', { name: label, exact: true }).click();
      }
      await typeTrigger.click();
      await viewToggle(page).getByRole('button', { name: '地図', exact: true }).click();
      await openVisibleUnlicensedPopup(page);
      await viewToggle(page).getByRole('button', { name: 'リスト', exact: true }).click();
      await expect(page.locator('section[aria-label="施設一覧"] > section')).toHaveCount(1);
      await expect(page.getByRole('region', { name: '地図で選択中の施設', exact: true })).toBeVisible();
    },
    scope: async () => ['section[aria-label="施設一覧"] > section', '[aria-label="表示切替"]'],
  },
  {
    name: '住所検索で自宅を指定した表示',
    viewport: { width: 1280, height: 800 },
    fullPage: false,
    setup: async (page, { facilities }) => {
      await filterToRepresentativeWards(page, facilities);
      const address = '大阪市北区中之島1-3-20';
      await page.route('https://msearch.gsi.go.jp/**', (route) =>
        route.fulfill({ json: [{ geometry: { coordinates: [135.5023, 34.6937] }, properties: { title: address } }] }),
      );
      await page.getByRole('searchbox', { name: '自宅の住所' }).fill(address);
      await page.getByRole('banner').getByRole('button', { name: '近い順に並べる' }).click();
      await expect(page.getByRole('status')).toHaveText([/北区中之島1-3-20/]);
      await expect(page.getByRole('article').first()).toContainText('自宅から');
    },
    scope: representativeCardScope,
  },
  {
    name: '全施設種別と空き人数の各状態を含む絞り込みとカード選択',
    viewport: { width: 390, height: 844 },
    fullPage: false,
    setup: async (page, { facilities, shared, open, ineligible, full }) => {
      await filterToRepresentativeWards(page, facilities);
      const ages = page.getByRole('group', { name: '年齢', exact: true });
      await ages.getByRole('button', { name: '0歳', exact: true }).click();
      await ages.getByRole('button', { name: '1歳', exact: true }).click();
      const wardIds = new Set(facilities.map((f) => f.ward));
      await expect(page.getByRole('article')).toHaveCount(
        data.facilities.filter((f) => wardIds.has(f.ward) && (f.vacancies[0] !== null || f.vacancies[1] !== null)).length,
      );
      for (const facility of facilities) await expect(facilityCard(page, facility)).toBeVisible();
      await expect(facilityCard(page, full).getByRole('cell').filter({ hasText: '×' }).first()).toBeVisible();
      await expect(facilityCard(page, ineligible).getByRole('cell').filter({ hasText: '—' }).first()).toBeVisible();
      const age = open.vacancies.findIndex((v, a) => v !== null && v > 0 && !open.sharedVacancy?.ages.includes(a));
      await expect(
        facilityCard(page, open).getByRole('cell', { name: new RegExp(`^${age}歳\\s*${open.vacancies[age]}$`) }),
      ).toBeVisible();
      const group = shared.sharedVacancy!;
      await expect(
        facilityCard(page, shared)
          .getByRole('cell')
          .filter({ hasText: `${group.ages.join('・')}歳` }),
      ).toHaveAttribute('title', `${group.ages.join('・')}歳: 空き${group.count}人（共有）`);
      await facilityCard(page, facilities[0]).getByRole('heading').click();
      await expect(facilityCard(page, facilities[0])).toHaveAttribute('aria-current', 'true');
    },
    scope: representativeCardScope,
  },
];

for (const state of accessibilityStates) {
  test(`${state.name}にアクセシビリティ違反がない`, async ({ page }, testInfo) => {
    // 全施設を描画した画面の検査は、遅い CI の runner で既定の30秒を超えることがある
    test.setTimeout(60_000);
    const reps = accessibilityRepresentatives();
    await page.setViewportSize(state.viewport);
    await state.setup(page, reps);
    const results = await mapAxe(page, state.fullPage ? [] : await state.scope(page, reps));
    const violations = results.flatMap((result) => result.violations);
    const incomplete = mapContrastSummary(results);
    await testInfo.attach('axe-color-contrast-incomplete', {
      body: JSON.stringify(incomplete, null, 2),
      contentType: 'application/json',
    });
    if (violations.length > 0) {
      await testInfo.attach('axe', { body: JSON.stringify(violations, null, 2), contentType: 'application/json' });
    }
    const details = violations
      .map((violation) => `${violation.id}: \n${violation.nodes.map((node) => node.target.join(' ')).join('\n')}`)
      .join('\n');
    expect(violations, details).toEqual([]);
  });
}
