import {
  expectPinProbe,
  expectSelectedPinCount,
  homePinShown,
  pinCentre,
  pinClickPoint,
  clickPin,
  pixelColors,
  cssColor,
  renderedPins,
  vacancyTotal,
} from './map.ts';
import { viewToggle } from './map.ts';
import { waitForLocation } from './location.ts';
import { expandFilters } from './filters.ts';
import { expect, test, type Page } from '@playwright/test';
import data from '../src/data/facilities.json' with { type: 'json' };
import { distanceMeters } from '../src/lib/geo.ts';

const ready = (page: Page) => page.locator('[aria-busy]:has(> .maplibregl-map)');
async function openFacility(page: Page, id: string) {
  await page.goto('/?facility=' + id);
  await expectPinProbe(page);
  await expect(page.locator('.maplibregl-popup')).toBeVisible();
  await expect(ready(page)).toHaveAttribute('aria-busy', 'false');
  await expectSelectedPinCount(page, 1);
}

test('ポップアップを開いたままドラッグしても地図の位置が引き戻されない', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await openFacility(page, data.facilities[0].id);
  const before = (await page.locator('.maplibregl-popup').boundingBox())!;
  const canvas = (await page.locator('.maplibregl-canvas').boundingBox())!;
  const x = canvas.x + canvas.width - 25;
  const y = canvas.y + canvas.height - 60;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - 400, y, { steps: 30 });
  // マウスを止めてから離し、慣性による移動とポップアップの引き戻しを区別する。
  await page.waitForTimeout(200);
  await page.mouse.up();
  await expect(ready(page)).toHaveAttribute('aria-busy', 'false');
  await expect
    .poll(async () => Math.abs((await page.locator('.maplibregl-popup').boundingBox())!.x - (before.x - 400)))
    .toBeLessThan(5);
  await expect(page.locator('.maplibregl-popup')).toHaveCount(1);
});

test('ポップアップを開いたまま現在地を選ぶと自宅と近い5施設が地図に収まる', async ({ page, context }) => {
  const home = { lat: 34.6937, lng: 135.5023 };
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ latitude: home.lat, longitude: home.lng });
  await page.setViewportSize({ width: 1280, height: 800 });
  const farthest = [...data.facilities].sort((a, b) => distanceMeters(home, b) - distanceMeters(home, a))[0];
  await openFacility(page, farthest.id);
  await page.getByRole('banner').getByRole('button', { name: '現在地', exact: true }).click();
  await waitForLocation(page);
  await expect.poll(() => homePinShown(page)).toBe(true);
  await expect(ready(page)).toHaveAttribute('aria-busy', 'false');
  const nearest = [...data.facilities].sort((a, b) => distanceMeters(home, a) - distanceMeters(home, b)).slice(0, 5);
  for (const facility of nearest) {
    await expect.poll(() => pinCentre(page, facility.id)).not.toBeNull();
  }
  await expect(page.locator('.maplibregl-popup')).toHaveCount(1);
  const homePin = (await renderedPins(page)).find((pin) => pin.layer === 'home-pin')!;
  const east = (farthest.lng - home.lng) * Math.cos((home.lat * Math.PI) / 180);
  const north = farthest.lat - home.lat;
  const length = Math.hypot(east, north);
  // 自宅のピンの外側で、選んだ施設へ向かう破線の一部を切り出す。
  const ends = [30, 70].map((distance) => ({
    x: homePin.clientX + (east / length) * distance,
    y: homePin.clientY - (north / length) * distance,
  }));
  const left = Math.min(ends[0].x, ends[1].x) - 4;
  const top = Math.min(ends[0].y, ends[1].y) - 4;
  const pixels = await pixelColors(
    page,
    left,
    top,
    Math.ceil(Math.abs(ends[0].x - ends[1].x)) + 8,
    Math.ceil(Math.abs(ends[0].y - ends[1].y)) + 8,
  );
  const accent = await cssColor(page, '--accent');
  expect(
    pixels.some((pixel) => pixel.every((value, i) => Math.abs(value - accent[i]) <= 12)),
    '自宅から選んだ施設への破線が --accent で描かれる',
  ).toBe(true);
});

test('閉じた詳細は年齢条件で施設を隠して戻しても閉じたままで、ピンで再度開ける', async ({ page }) => {
  const facility = data.facilities.find((candidate) => candidate.vacancies[0] === null)!;
  await openFacility(page, facility.id);
  await page.locator('section[aria-label="地図"]').getByRole('button', { name: 'Close popup' }).click();
  await expect(page.locator('.maplibregl-popup')).toHaveCount(0);
  await page.getByRole('region', { name: '絞り込み' }).getByRole('button', { name: '0歳', exact: true }).click();
  await expectSelectedPinCount(page, 0);
  await page.getByRole('region', { name: '絞り込み' }).getByRole('button', { name: '0歳', exact: true }).click();
  await expectSelectedPinCount(page, 1);
  await expect(ready(page)).toHaveAttribute('aria-busy', 'false');
  await expect(page.locator('.maplibregl-popup')).toHaveCount(0);
  await clickPin(page, facility.id);
  await expect(page.locator('.maplibregl-popup')).toBeVisible();
  await clickPin(page, facility.id);
  await expect(page.locator('.maplibregl-popup')).toHaveCount(0);
});

test('同じ段でラベルが違うピンは南を手前に描き、画素で選んだ点からその施設を選べる', async ({ page }, testInfo) => {
  const candidates = data.facilities.filter((facility) => facility.licensing === 'licensed' && vacancyTotal(facility) > 0);
  const pair = candidates
    .flatMap((north) =>
      candidates
        .filter(
          (south) =>
            north.lat > south.lat &&
            north.facilityType !== south.facilityType &&
            vacancyTotal(north) !== vacancyTotal(south) &&
            distanceMeters(north, south) < 15,
        )
        .map((south) => ({ north, south, distance: distanceMeters(north, south) })),
    )
    .sort((a, b) => a.distance - b.distance)[0];
  expect(pair, '同じ空きありの段でラベルが違い、近接して重なる施設の組').toBeDefined();
  const { north, south } = pair;
  expect(north.lat).toBeGreaterThan(south.lat);
  expect(vacancyTotal(north)).not.toBe(vacancyTotal(south));
  await page.setViewportSize({ width: 1280, height: 800 });
  await openFacility(page, south.id);
  await page.getByRole('region', { name: '地図', exact: true }).getByRole('button', { name: 'Close popup' }).click();
  await page.evaluate(() => {
    history.pushState({}, '', '/');
    window.dispatchEvent(new PopStateEvent('popstate'));
  });
  await expectSelectedPinCount(page, 0);
  const centre = (await pinCentre(page, south.id))!;
  const northCentre = (await pinCentre(page, north.id))!;
  expect(Math.hypot(centre.x - northCentre.x, centre.y - northCentre.y)).toBeLessThan(9);
  const capture = () => pixelColors(page, centre.x - 5, centre.y - 5, 10, 10);
  const both = await capture();
  const filters = page.getByRole('region', { name: '絞り込み' });
  const typeLabels: Record<string, string> = {
    nursery: '保育所',
    kodomoen: '認定こども園',
    community: '地域型保育（0〜2歳）',
    kigyo: '企業主導型',
  };
  const typeTrigger = filters.getByRole('button', { name: /^種別 / });
  const northFilter = filters.getByRole('group', { name: '種別', exact: true }).getByRole('button', {
    name: typeLabels[north.facilityType],
    exact: true,
  });
  const southFilter = filters.getByRole('group', { name: '種別', exact: true }).getByRole('button', {
    name: typeLabels[south.facilityType],
    exact: true,
  });
  await typeTrigger.click();
  await northFilter.click();
  await typeTrigger.click();
  await expect.poll(() => pinCentre(page, north.id)).toBeNull();
  await expect(ready(page)).toHaveAttribute('aria-busy', 'false');
  const southOnly = await capture();
  expect(both).toEqual(southOnly);
  await typeTrigger.click();
  await northFilter.click();
  await southFilter.click();
  await typeTrigger.click();
  await expect.poll(() => pinCentre(page, south.id)).toBeNull();
  await expect(ready(page)).toHaveAttribute('aria-busy', 'false');
  const northOnly = await capture();
  const labelColor = await cssColor(page, '--surface');
  const labelPixel = southOnly.findIndex(
    (color, index) =>
      color.every((c, i) => Math.abs(c - labelColor[i]) < 12) && northOnly[index].some((c, i) => Math.abs(c - color[i]) > 100),
  );
  expect(labelPixel).toBeGreaterThanOrEqual(0);
  await typeTrigger.click();
  await southFilter.click();
  await typeTrigger.click();
  await expect.poll(() => pinCentre(page, south.id)).not.toBeNull();
  await expect(ready(page)).toHaveAttribute('aria-busy', 'false');
  const point = {
    x: Math.floor(centre.x - 5) + (labelPixel % 10) + 0.5,
    y: Math.floor(centre.y - 5) + Math.floor(labelPixel / 10) + 0.5,
  };
  await testInfo.attach('south-over-north-label', {
    body: JSON.stringify({ north: north.id, south: south.id, both, southOnly, northOnly, point }),
    contentType: 'application/json',
  });
  await page.mouse.click(point.x, point.y);
  await expect(page.locator('article[aria-current="true"]')).toHaveAttribute('data-facility-id', south.id);
});

test('閉じた詳細は別のカードを選んでから選び直すと再び開く', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  await expectPinProbe(page);
  const [first, second] = data.facilities;
  const card = (id: string) => page.locator('article[data-facility-id="' + id + '"]');
  await card(first.id).getByRole('heading').click();
  await expect(page.getByRole('group', { name: '施設の詳細' })).toContainText(first.name);
  await page.locator('section[aria-label="地図"]').getByRole('button', { name: 'Close popup' }).click();
  await card(second.id).getByRole('heading').click();
  await expect(page.getByRole('group', { name: '施設の詳細' })).toContainText(second.name);
  await card(first.id).getByRole('heading').click();
  await expect(page.getByRole('group', { name: '施設の詳細' })).toContainText(first.name);
});

for (const viewport of [
  { width: 1280, height: 500 },
  { width: 390, height: 250 },
]) {
  test('初期URL選択の詳細が地図内に収まる ' + viewport.width + '×' + viewport.height, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.goto('/?facility=taisho-82305');
    if (viewport.width === 390) await viewToggle(page).getByRole('button', { name: '地図', exact: true }).click();
    await expectPinProbe(page);
    await expect(ready(page)).toHaveAttribute('aria-busy', 'false');
    const map = (await page.locator('.maplibregl-map').boundingBox())!;
    await expect
      .poll(async () => {
        const popup = (await page.locator('.maplibregl-popup').boundingBox())!;
        return (
          popup.x >= map.x &&
          popup.y >= map.y &&
          popup.x + popup.width <= map.x + map.width &&
          popup.y + popup.height <= map.y + map.height
        );
      })
      .toBe(true);
  });
}

type Box = { x: number; y: number; width: number; height: number };

function expectNoOverlap(a: Box, b: Box, message: string) {
  const overlaps = a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
  expect(overlaps, message).toBe(false);
}

async function expectViewToggleFloating(page: Page, viewport: { width: number; height: number }) {
  const toggle = (await viewToggle(page).boundingBox())!;
  expect(Math.abs(toggle.x + toggle.width / 2 - viewport.width / 2), '表示切替が画面下部中央に浮かぶ').toBeLessThan(1);
  expect(Math.abs(toggle.y + toggle.height - (viewport.height - 24)), '表示切替が画面下部中央に浮かぶ').toBeLessThan(1);
  return toggle;
}

test('モバイルの地図モードでは表示切替を画面下部中央に固定したまま全幅表示で凡例を右上に畳み、地図を広げるボタンで全画面にでき、自宅を描画範囲の中央に置く', async ({
  page,
  context,
}) => {
  const viewport = { width: 412, height: 915 };
  const home = { lat: 34.675, lng: 135.535 };
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ latitude: home.lat, longitude: home.lng });
  await page.setViewportSize(viewport);
  await page.goto('/');
  await page.getByRole('banner').getByRole('button', { name: '現在地', exact: true }).click();
  await waitForLocation(page);
  const toggleBefore = await expectViewToggleFloating(page, viewport);

  await viewToggle(page).getByRole('button', { name: '地図', exact: true }).click();
  await expectPinProbe(page);
  await expect(ready(page)).toHaveAttribute('aria-busy', 'false');
  await expect.poll(() => homePinShown(page)).toBe(true);

  const toggleAfter = await expectViewToggleFloating(page, viewport);
  expect(Math.abs(toggleAfter.width - toggleBefore.width)).toBeLessThan(1);
  expect(Math.abs(toggleAfter.height - toggleBefore.height)).toBeLessThan(1);

  const layout = await page.evaluate(() => ({
    scrollHeight: document.documentElement.scrollHeight,
    innerHeight: window.innerHeight,
    scrollY: window.scrollY,
  }));
  expect(layout.scrollY).toBe(0);
  expect(layout.scrollHeight).toBeGreaterThan(layout.innerHeight);

  const map = (await page.locator('.maplibregl-map').boundingBox())!;
  expect(map.x).toBe(0);
  expect(map.width).toBe(412);
  expect(Math.abs(map.height - viewport.height)).toBeLessThan(2);

  const mapRegion = page.getByRole('region', { name: '地図', exact: true });
  const legendToggle = mapRegion.getByRole('button', { name: '凡例', exact: true });
  const legendPanel = mapRegion.getByRole('group', { name: '地図の凡例' });
  const expectLegendToggleAtTopRight = async () => {
    const mapBox = (await page.locator('.maplibregl-map').boundingBox())!;
    const toggleBox = (await legendToggle.boundingBox())!;
    expect(toggleBox.height).toBeGreaterThanOrEqual(36);
    expect(Math.abs(toggleBox.y - (mapBox.y + 10)), '凡例ボタンが地図の右上にある').toBeLessThan(2);
    expect(Math.abs(toggleBox.x + toggleBox.width - (viewport.width - 10)), '凡例ボタンが地図の右上にある').toBeLessThan(2);
    for (const control of [
      mapRegion.getByRole('button', { name: 'Zoom in', exact: true }),
      mapRegion.getByRole('button', { name: '自宅に戻る', exact: true }),
    ]) {
      expectNoOverlap(toggleBox, (await control.boundingBox())!, '凡例ボタンが地図の操作ボタンと重ならない');
    }
  };
  await expect(legendToggle).toHaveAttribute('aria-expanded', 'false');
  await expect(legendPanel).toHaveCount(0);
  await expectLegendToggleAtTopRight();

  // 凡例ボタンで縦並びの凡例が下に開き、地図外のクリックや Escape で閉じる。
  await legendToggle.click();
  await expect(legendToggle).toHaveAttribute('aria-expanded', 'true');
  await expect(legendPanel).toBeVisible();
  await expect(legendPanel).toContainText('自宅');
  const legendToggleBox = (await legendToggle.boundingBox())!;
  const legendPanelBox = (await legendPanel.boundingBox())!;
  expect(legendPanelBox.y).toBeGreaterThanOrEqual(legendToggleBox.y + legendToggleBox.height);
  expect(legendPanelBox.x + legendPanelBox.width).toBeLessThanOrEqual(viewport.width);
  expect(legendPanelBox.y + legendPanelBox.height).toBeLessThan(viewport.height / 2);
  expectNoOverlap(
    legendPanelBox,
    (await mapRegion.getByRole('button', { name: 'Zoom in', exact: true }).boundingBox())!,
    '凡例が地図の操作ボタンと重ならない',
  );
  await page.keyboard.press('Escape');
  await expect(legendPanel).toHaveCount(0);
  await expect(legendToggle).toHaveAttribute('aria-expanded', 'false');
  await expect(legendToggle).toBeFocused();
  await legendToggle.click();
  await expect(legendPanel).toBeVisible();
  await page.getByRole('banner').click({ position: { x: 4, y: 4 } });
  await expect(legendPanel).toHaveCount(0);

  const expectHomeCentered = async () => {
    await expect
      .poll(async () => {
        const mapBox = (await page.locator('.maplibregl-map').boundingBox())!;
        const toggle = (await viewToggle(page).boundingBox())!;
        const homePin = (await renderedPins(page)).find((pin) => pin.layer === 'home-pin');
        if (!homePin) return Number.POSITIVE_INFINITY;
        const targetX = mapBox.x + mapBox.width / 2;
        const targetY = (mapBox.y + toggle.y) / 2;
        return Math.hypot(homePin.clientX - targetX, homePin.clientY - targetY);
      })
      .toBeLessThan(2);
  };
  await expectHomeCentered();

  const nearest = [...data.facilities].sort((a, b) => distanceMeters(home, a) - distanceMeters(home, b)).slice(0, 5);
  for (const facility of nearest) {
    await expect.poll(() => pinCentre(page, facility.id)).not.toBeNull();
  }

  // 地図を広げるボタンで地図が画面上端まで広がり、自宅ピンが見えている範囲の中央に追従する。
  await expect(viewToggle(page).getByRole('button')).toHaveText(['リスト', '地図']);
  const scrollToTop = page.getByRole('button', { name: '先頭に戻る', exact: true });
  const expandMap = page.getByRole('button', { name: '地図を広げる', exact: true });
  await expect(scrollToTop).toHaveCount(0);
  await expect(expandMap).toBeVisible();
  const expectFloatingButtonClear = async (button: typeof expandMap) => {
    const box = (await button.boundingBox())!;
    const toggle = await expectViewToggleFloating(page, viewport);
    expect(Math.abs(box.x + box.width - (viewport.width - 16)), 'ボタンが右下にある').toBeLessThan(1);
    expect(Math.abs(box.y + box.height - (toggle.y + toggle.height)), 'ボタンが表示切替と同じ高さにある').toBeLessThan(1);
    expectNoOverlap(box, toggle, 'ボタンが表示切替と重ならない');
    const attribution = (await page.locator('.maplibregl-ctrl-attrib').boundingBox())!;
    expect(attribution.y + attribution.height).toBeLessThanOrEqual(viewport.height + 1);
    expectNoOverlap(box, attribution, 'ボタンが地図の帰属表示と重ならない');
    expectNoOverlap(toggle, attribution, '表示切替が地図の帰属表示と重ならない');
  };
  await expectFloatingButtonClear(expandMap);
  const pinBeforeExpand = (await renderedPins(page)).find((pin) => pin.layer === 'home-pin')!;
  await expandMap.click();
  await expect(scrollToTop).toBeVisible();
  await expect(expandMap).toHaveCount(0);
  await expect.poll(async () => Math.abs((await page.locator('.maplibregl-map').boundingBox())!.y)).toBeLessThan(2);
  await expect(ready(page)).toHaveAttribute('aria-busy', 'false');
  await expectFloatingButtonClear(scrollToTop);
  await expectLegendToggleAtTopRight();
  await expectHomeCentered();
  const pinWhileExpanded = (await renderedPins(page)).find((pin) => pin.layer === 'home-pin')!;
  expect(pinWhileExpanded.clientY).toBeLessThan(pinBeforeExpand.clientY - 50);

  await scrollToTop.click();
  await expect(expandMap).toBeVisible();
  await expect(scrollToTop).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeLessThan(2);
  await expect(ready(page)).toHaveAttribute('aria-busy', 'false');
  await expectLegendToggleAtTopRight();
  await expectHomeCentered();

  // 地図モードで区の選択パネルを開いてもオーバーレイで表示され、地図の高さは変わらない。
  await expandFilters(page);
  const wardTrigger = page.getByRole('region', { name: '絞り込み' }).getByRole('button', { name: /^区 / });
  await wardTrigger.click();
  await expect(page.getByRole('group', { name: '区', exact: true })).toBeVisible();
  const mapWhilePanelOpen = (await page.locator('.maplibregl-map').boundingBox())!;
  expect(Math.abs(mapWhilePanelOpen.height - map.height)).toBeLessThan(1);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('group', { name: '区', exact: true })).toHaveCount(0);

  // 手動ドラッグは自由にでき、リストへ戻してから再度地図を開くと自宅が中央に戻る。
  const dragX = map.x + map.width - 40;
  const dragY = (map.y + 915) / 2;
  await page.mouse.move(dragX, dragY);
  await page.mouse.down();
  await page.mouse.move(dragX - 150, dragY - 120, { steps: 15 });
  await page.waitForTimeout(200);
  await page.mouse.up();
  await expect(ready(page)).toHaveAttribute('aria-busy', 'false');
  const toggleNow = (await viewToggle(page).boundingBox())!;
  const draggedPin = (await renderedPins(page)).find((pin) => pin.layer === 'home-pin')!;
  expect(
    Math.hypot(draggedPin.clientX - (map.x + map.width / 2), draggedPin.clientY - (map.y + toggleNow.y) / 2),
  ).toBeGreaterThan(50);

  await viewToggle(page).getByRole('button', { name: 'リスト', exact: true }).click();
  await viewToggle(page).getByRole('button', { name: '地図', exact: true }).click();
  await expect(ready(page)).toHaveAttribute('aria-busy', 'false');
  await expectHomeCentered();
});

test('低い画面のモバイルでも地図が上端に届くまで手動スクロールすると地図が広がり自宅が中央に追従する', async ({
  page,
  context,
}) => {
  const home = { lat: 34.675, lng: 135.535 };
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ latitude: home.lat, longitude: home.lng });
  // 絞り込みが2段に折り返す幅で、表示切替より上に地図の最小表示高さ（120px）が残る低い画面
  const viewportHeight = 590;
  await page.setViewportSize({ width: 375, height: viewportHeight });
  await page.goto('/');
  await page.getByRole('banner').getByRole('button', { name: '現在地', exact: true }).click();
  await waitForLocation(page);
  await viewToggle(page).getByRole('button', { name: '地図', exact: true }).click();
  await expectPinProbe(page);
  await expect(ready(page)).toHaveAttribute('aria-busy', 'false');
  await expect.poll(() => homePinShown(page)).toBe(true);

  const mapBefore = (await page.locator('.maplibregl-map').boundingBox())!;
  const visibleBefore = viewportHeight - mapBefore.y;
  expect(visibleBefore).toBeLessThan(400);

  const expectHomeCentered = async () => {
    await expect
      .poll(async () => {
        const mapBox = (await page.locator('.maplibregl-map').boundingBox())!;
        const toggle = (await viewToggle(page).boundingBox())!;
        const homePin = (await renderedPins(page)).find((pin) => pin.layer === 'home-pin');
        if (!homePin) return Number.POSITIVE_INFINITY;
        return Math.hypot(homePin.clientX - (mapBox.x + mapBox.width / 2), homePin.clientY - (mapBox.y + toggle.y) / 2);
      })
      .toBeLessThan(2);
  };
  await expectHomeCentered();

  // 途中までスクロールしても中央に追従する。
  const maxScroll = await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight);
  expect(maxScroll).toBeGreaterThan(100);
  await page.evaluate((y) => window.scrollTo(0, y), Math.round(maxScroll / 2));
  await expect(ready(page)).toHaveAttribute('aria-busy', 'false');
  await expectHomeCentered();

  // 地図が上端に届く位置までスクロールすると、地図領域が広がり先頭に戻るボタンが表示される。
  await page.evaluate((y) => window.scrollTo(0, y), maxScroll);
  await expect(ready(page)).toHaveAttribute('aria-busy', 'false');
  const mapCollapsed = (await page.locator('.maplibregl-map').boundingBox())!;
  expect(Math.abs(mapCollapsed.y)).toBeLessThan(2);
  expect(viewportHeight - mapCollapsed.y).toBeGreaterThan(visibleBefore + 100);
  await expect(page.getByRole('button', { name: '先頭に戻る', exact: true })).toBeVisible();
  await expectHomeCentered();
});

test('モバイルのリスト初期表示では地図を先読みせず、深くスクロールした状態でも先頭に戻るボタンで即座にヘッダーへ戻れる', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await expect(page.getByRole('region', { name: '施設一覧' }).getByRole('article').first()).toBeVisible();
  await expect(page.locator('.maplibregl-map')).toHaveCount(0);
  await expect(viewToggle(page).getByRole('button')).toHaveText(['リスト', '地図']);

  const scrollToTop = page.getByRole('button', { name: '先頭に戻る', exact: true });
  await expect(scrollToTop).toHaveCount(0);

  await page.evaluate(() => window.scrollTo(0, 5000));
  await expect(scrollToTop).toBeVisible();
  await scrollToTop.click();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeLessThan(2);
  await expect(scrollToTop).toHaveCount(0);
  await expect(page.locator('.maplibregl-map')).toHaveCount(0);

  await viewToggle(page).getByRole('button', { name: '地図', exact: true }).click();
  await expectPinProbe(page);
  await expect(page.locator('.maplibregl-map')).toHaveCount(1);
});

test('地図を動かしても自宅に戻るボタンで自宅と近い5施設が中央に戻る', async ({ page, context }) => {
  const home = { lat: 34.675, lng: 135.535 };
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ latitude: home.lat, longitude: home.lng });
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  await expectPinProbe(page);
  await expect(ready(page)).toHaveAttribute('aria-busy', 'false');

  const mapRegion = page.getByRole('region', { name: '地図', exact: true });
  const homeButton = mapRegion.getByRole('button', { name: '自宅に戻る', exact: true });
  await expect(homeButton).toHaveCount(0);

  await page.getByRole('banner').getByRole('button', { name: '現在地', exact: true }).click();
  await waitForLocation(page);
  await expect.poll(() => homePinShown(page)).toBe(true);
  await expect(ready(page)).toHaveAttribute('aria-busy', 'false');
  await expect(homeButton).toBeVisible();

  const zoomOutBox = (await mapRegion.getByRole('button', { name: 'Zoom out', exact: true }).boundingBox())!;
  const homeBox = (await homeButton.boundingBox())!;
  expect(Math.abs(homeBox.x - zoomOutBox.x)).toBeLessThan(1);
  expect(Math.abs(homeBox.width - zoomOutBox.width)).toBeLessThan(1);
  expect(homeBox.y).toBeGreaterThan(zoomOutBox.y + zoomOutBox.height);

  const map = (await page.locator('.maplibregl-map').boundingBox())!;
  const legend = (await page.getByRole('group', { name: '地図の凡例' }).boundingBox())!;
  const expectHomeCentered = async () => {
    await expect
      .poll(async () => {
        const homePin = (await renderedPins(page)).find((pin) => pin.layer === 'home-pin');
        if (!homePin) return Number.POSITIVE_INFINITY;
        const targetX = map.x + map.width / 2;
        const targetY = (map.y + legend.y) / 2;
        return Math.hypot(homePin.clientX - targetX, homePin.clientY - targetY);
      })
      .toBeLessThan(2);
  };
  await expectHomeCentered();

  const dragX = map.x + map.width - 40;
  const dragY = map.y + map.height / 2;
  await page.mouse.move(dragX, dragY);
  await page.mouse.down();
  await page.mouse.move(dragX - 300, dragY - 200, { steps: 15 });
  await page.waitForTimeout(200);
  await page.mouse.up();
  await expect(ready(page)).toHaveAttribute('aria-busy', 'false');
  const draggedPin = (await renderedPins(page)).find((pin) => pin.layer === 'home-pin');
  expect(
    draggedPin
      ? Math.hypot(draggedPin.clientX - (map.x + map.width / 2), draggedPin.clientY - (map.y + legend.y) / 2)
      : Number.POSITIVE_INFINITY,
  ).toBeGreaterThan(100);

  await homeButton.click();
  await expect(ready(page)).toHaveAttribute('aria-busy', 'false');
  await expectHomeCentered();

  const nearest = [...data.facilities].sort((a, b) => distanceMeters(home, a) - distanceMeters(home, b)).slice(0, 5);
  for (const facility of nearest) {
    await expect.poll(() => pinCentre(page, facility.id)).not.toBeNull();
  }

  await page.getByRole('banner').getByRole('button', { name: '解除', exact: true }).click();
  await expect(homeButton).toHaveCount(0);
});

test('施設を選択した状態で地図上の自宅ピンをクリックすると選択が解除される', async ({ page, context }) => {
  const home = { lat: 34.675, lng: 135.535 };
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ latitude: home.lat, longitude: home.lng });
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  await expectPinProbe(page);
  await expect(ready(page)).toHaveAttribute('aria-busy', 'false');

  await page.getByRole('banner').getByRole('button', { name: '現在地', exact: true }).click();
  await waitForLocation(page);
  await expect.poll(() => homePinShown(page)).toBe(true);
  await expect(ready(page)).toHaveAttribute('aria-busy', 'false');

  const canvas = page.locator('canvas.maplibregl-canvas');
  const homePoint = (await pinClickPoint(page, 'home'))!;
  expect(homePoint).not.toBeNull();

  // 未選択のときは自宅ピンにカーソルを合わせても pointer にならず、クリックしても選択されない。
  await page.mouse.move(homePoint.x, homePoint.y);
  await expect(canvas).not.toHaveCSS('cursor', 'pointer');
  await page.mouse.click(homePoint.x, homePoint.y);
  await expectSelectedPinCount(page, 0);
  await expect(page.locator('article[aria-current="true"]')).toHaveCount(0);

  // 自宅より北側の近い施設を選び、ポップアップが自宅ピンに重ならない状態で検証する。
  const facility = [...data.facilities]
    .filter((candidate) => candidate.lat > home.lat)
    .sort((a, b) => distanceMeters(home, a) - distanceMeters(home, b))[0];
  await clickPin(page, facility.id);
  await expectSelectedPinCount(page, 1);
  await expect(page.locator('.maplibregl-popup')).toHaveCount(1);
  await expect(page.locator('article[aria-current="true"]')).toHaveAttribute('data-facility-id', facility.id);
  await expect.poll(() => new URL(page.url()).searchParams.get('facility')).toBe(facility.id);
  await expect(ready(page)).toHaveAttribute('aria-busy', 'false');

  const homeBeforeDeselect = (await pinClickPoint(page, 'home'))!;
  expect(homeBeforeDeselect).not.toBeNull();
  await page.mouse.move(homeBeforeDeselect.x, homeBeforeDeselect.y);
  await expect(canvas).toHaveCSS('cursor', 'pointer');

  await page.mouse.click(homeBeforeDeselect.x, homeBeforeDeselect.y);
  await expectSelectedPinCount(page, 0);
  await expect(page.locator('.maplibregl-popup')).toHaveCount(0);
  await expect(page.locator('article[aria-current="true"]')).toHaveCount(0);
  await expect.poll(() => new URL(page.url()).searchParams.has('facility')).toBe(false);
  await expect(canvas).not.toHaveCSS('cursor', 'pointer');
  await expect(ready(page)).toHaveAttribute('aria-busy', 'false');
  const homeAfterDeselect = (await pinCentre(page, 'home'))!;
  expect(Math.hypot(homeAfterDeselect.x - homeBeforeDeselect.x, homeAfterDeselect.y - homeBeforeDeselect.y)).toBeLessThan(2);

  // ポップアップだけ閉じた選択状態からも自宅ピンで選択を解除できる。
  await clickPin(page, facility.id);
  await expectSelectedPinCount(page, 1);
  await expect(ready(page)).toHaveAttribute('aria-busy', 'false');
  await page.getByRole('region', { name: '地図', exact: true }).getByRole('button', { name: 'Close popup' }).click();
  await expect(page.locator('.maplibregl-popup')).toHaveCount(0);
  await expectSelectedPinCount(page, 1);
  await clickPin(page, 'home');
  await expectSelectedPinCount(page, 0);
  await expect(page.locator('article[aria-current="true"]')).toHaveCount(0);
  await expect.poll(() => new URL(page.url()).searchParams.has('facility')).toBe(false);
});

test('mobile: 地図で施設を選択した状態で自宅ピンをタップすると選択とピン留めが解除される', async ({ browser }) => {
  const home = { lat: 34.675, lng: 135.535 };
  const context = await browser.newContext({
    hasTouch: true,
    viewport: { width: 390, height: 844 },
    permissions: ['geolocation'],
    geolocation: { latitude: home.lat, longitude: home.lng },
  });
  const page = await context.newPage();
  try {
    await page.goto('/');
    await page.getByRole('banner').getByRole('button', { name: '現在地', exact: true }).tap();
    await waitForLocation(page);
    await viewToggle(page).getByRole('button', { name: '地図', exact: true }).tap();
    await expectPinProbe(page);
    await expect(ready(page)).toHaveAttribute('aria-busy', 'false');
    await expect.poll(() => homePinShown(page)).toBe(true);

    const facility = [...data.facilities]
      .filter((candidate) => candidate.lat > home.lat)
      .sort((a, b) => distanceMeters(home, a) - distanceMeters(home, b))[0];
    const facilityPoint = (await pinClickPoint(page, facility.id))!;
    expect(facilityPoint).not.toBeNull();
    await page.touchscreen.tap(facilityPoint.x, facilityPoint.y);
    await expectSelectedPinCount(page, 1);
    await expect(page.locator('.maplibregl-popup')).toHaveCount(1);
    await expect.poll(() => new URL(page.url()).searchParams.get('facility')).toBe(facility.id);
    await expect(ready(page)).toHaveAttribute('aria-busy', 'false');

    const homePoint = (await pinClickPoint(page, 'home'))!;
    expect(homePoint).not.toBeNull();
    await page.touchscreen.tap(homePoint.x, homePoint.y);
    await expectSelectedPinCount(page, 0);
    await expect(page.locator('.maplibregl-popup')).toHaveCount(0);
    await expect.poll(() => new URL(page.url()).searchParams.has('facility')).toBe(false);

    await viewToggle(page).getByRole('button', { name: 'リスト', exact: true }).tap();
    await expect(page.getByRole('region', { name: '地図で選択中の施設', exact: true })).toHaveCount(0);
    await expect(page.locator('article[aria-current="true"]')).toHaveCount(0);

    // 同じ施設をリストから選び直しても古いピン留めが復活しない。
    await page.locator(`article[data-facility-id="${facility.id}"]`).getByRole('heading').tap();
    await expect(page.locator('article[aria-current="true"]')).toHaveAttribute('data-facility-id', facility.id);
    await expect(page.getByRole('region', { name: '地図で選択中の施設', exact: true })).toHaveCount(0);
  } finally {
    await context.close();
  }
});
