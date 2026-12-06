import { expectFacilityPinCount, clickPin, viewToggle, zoomToPin } from './map.ts';
import { expect, test, type Locator, type Page } from '@playwright/test';
import data from '../src/data/facilities.json' with { type: 'json' };

async function waitForFrames(page: Page, count = 30) {
  await page.evaluate(async (frameCount) => {
    for (let frame = 0; frame < frameCount; frame++) {
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    }
  }, count);
}

async function expectClearOfViewToggle(page: Page, card: Locator, message: string) {
  const box = (await card.boundingBox())!;
  const toggle = (await viewToggle(page).boundingBox())!;
  expect(box.y, message).toBeGreaterThanOrEqual(0);
  expect(box.y + box.height, message).toBeLessThanOrEqual(toggle.y);
}

for (const { viewport, id } of [
  { viewport: { width: 1280, height: 800 }, id: 'tsurumi-184308' },
  { viewport: { width: 1920, height: 1080 }, id: 'tsurumi-184308' },
  { viewport: { width: 2560, height: 1440 }, id: 'tsurumi-184308' },
  { viewport: { width: 2560, height: 1440 }, id: 'nishi-kigyo-01' },
]) {
  test(`${viewport.width}px: ピンで選んだ遠い施設 ${id} のカード全体が描画後も表示される`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.goto('/');
    await page.route('**/__scroll-test.css', (route) =>
      route.fulfill({
        contentType: 'text/css',
        body: 'article[data-facility-id]{contain-intrinsic-height:auto 100px !important}',
      }),
    );
    await page.addStyleTag({ url: '/__scroll-test.css' });
    const cards = page.locator('article[data-facility-id]');
    await expect(cards).toHaveCount(data.facilities.length);
    await expect(page.locator('[aria-busy]:has(> .maplibregl-map)')).toHaveAttribute('aria-busy', 'false');
    const order = await cards.evaluateAll((nodes) => nodes.map((node) => node.getAttribute('data-facility-id')));
    expect(order.indexOf(id)).toBeGreaterThanOrEqual(Math.floor(order.length / 2));
    const facility = data.facilities.find((candidate) => candidate.id === id);
    if (!facility) throw new Error('回帰検証で選ぶ施設 ' + id + ' がデータに存在しない');
    await expectFacilityPinCount(page, data.facilities.length);
    await zoomToPin(page, id);
    await clickPin(page, id);
    const selected = page.locator('article[aria-current="true"]');
    await expect(selected).toHaveCount(1);
    await expect(selected).toHaveAttribute('data-facility-id', id);
    await waitForFrames(page);
    await expect(selected).toBeInViewport({ ratio: 0.99 });
    await expect(page.getByRole('group', { name: '施設の詳細' })).toContainText(facility.name);
    await waitForFrames(page);
    await expect(selected).toBeInViewport({ ratio: 0.99 });
  });
}

for (const viewport of [
  { width: 1280, height: 800 },
  { width: 1920, height: 1080 },
  { width: 2560, height: 1440 },
]) {
  test(`${viewport.width}px: 初期 URL の鶴見区の施設のカード全体へ移動する`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.goto('/?facility=tsurumi-184308');
    const selected = page.locator('article[aria-current="true"]');
    await expect(selected).toHaveCount(1);
    await expect(selected).toHaveAttribute('data-facility-id', 'tsurumi-184308');
    await expect(page.locator('[aria-busy]:has(> .maplibregl-map)')).toHaveAttribute('aria-busy', 'false');
    await waitForFrames(page);
    await expect(selected).toBeInViewport({ ratio: 0.99 });
    await waitForFrames(page);
    await expect(selected).toBeInViewport({ ratio: 0.99 });
  });
}

for (const viewport of [
  { width: 1280, height: 800 },
  { width: 1920, height: 1080 },
]) {
  test(viewport.width + 'px: カード上のホイールによる一覧のスクロールを巻き戻さない', async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.goto('/');
    await expect(page.locator('article[data-facility-id]')).toHaveCount(data.facilities.length);
    await expect(page.locator('[aria-busy]:has(> .maplibregl-map)')).toHaveAttribute('aria-busy', 'false');
    const facility = data.facilities.find((candidate) => candidate.id === 'tsurumi-184308');
    if (!facility) throw new Error('回帰検証で選ぶ施設 tsurumi-184308 がデータに存在しない');
    const pane = await page.getByRole('region', { name: '施設一覧', exact: true }).boundingBox();
    if (!pane) throw new Error('施設一覧の表示領域がない');
    await page.mouse.move(pane.x + pane.width * 0.25, pane.y + pane.height * 0.8);
    await expectFacilityPinCount(page, data.facilities.length);
    await zoomToPin(page, facility.id);
    const observation = page.evaluate(async () => {
      let trusted = false;
      let overCard = false;
      window.addEventListener(
        'wheel',
        (event) => {
          trusted = event.isTrusted;
          overCard = event.target instanceof Element && event.target.closest('article[data-facility-id]') !== null;
        },
        { once: true, capture: true },
      );
      await new Promise<void>((resolve) => window.addEventListener('wheel', () => resolve(), { once: true }));
      for (let frame = 0; frame < 35; frame++) await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      return { trusted, overCard };
    });
    await clickPin(page, facility.id);
    await page.mouse.move(pane.x + pane.width * 0.25, pane.y + pane.height * 0.8);
    await page.mouse.wheel(0, -600);
    const result = await observation;
    await test.info().attach('wheel-scroll', { body: JSON.stringify(result), contentType: 'application/json' });
    expect(result.trusted).toBe(true);
    expect(result.overCard, 'カード上でホイール入力を受け取る').toBe(true);
    await expect(page.locator('article[aria-current="true"]')).not.toBeInViewport();
  });
}

test('mobile: 地図で選んだ施設をスクロール位置を保ったまま先頭にピン留めし、一覧の位置へ移動後に先頭へ戻れる', async ({
  page,
}) => {
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 412, height: 915 });
  await page.goto('/');
  const cards = page.locator('article[data-facility-id]');
  await expect(cards).toHaveCount(data.facilities.length);
  const initialOrder = await cards.evaluateAll((nodes) => nodes.map((node) => node.getAttribute('data-facility-id')));
  const id = 'tsurumi-184308';
  const originalIndex = initialOrder.indexOf(id);
  expect(originalIndex).toBeGreaterThanOrEqual(Math.floor(initialOrder.length / 2));

  const scrollToTop = page.getByRole('button', { name: '先頭に戻る', exact: true });
  await expect(scrollToTop).toHaveCount(0);

  await viewToggle(page).getByRole('button', { name: '地図', exact: true }).click();
  await expect(page.locator('[aria-busy]:has(> .maplibregl-map)')).toHaveAttribute('aria-busy', 'false');
  await expectFacilityPinCount(page, data.facilities.length);
  await zoomToPin(page, id);
  await clickPin(page, id);

  await viewToggle(page).getByRole('button', { name: 'リスト', exact: true }).click();
  await waitForFrames(page);

  // スクロール位置は動かず、ヘッダーが見えたまま維持される。
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  await expect(scrollToTop).toHaveCount(0);

  const pinned = page.getByRole('region', { name: '地図で選択中の施設', exact: true });
  await expect(pinned).toBeVisible();
  const selected = page.locator('article[aria-current="true"]');
  await expect(selected).toHaveCount(1);
  await expect(selected).toHaveAttribute('data-facility-id', id);
  await expect(pinned.locator('article[aria-current="true"]')).toHaveCount(1);
  await expect(cards).toHaveCount(data.facilities.length);
  await expect(selected).toBeInViewport({ ratio: 0.99 });
  await expectClearOfViewToggle(page, selected, 'ピン留めカードが下部の表示切替に隠れない');

  // 地図へ戻ってもスクロール位置は維持される。
  await viewToggle(page).getByRole('button', { name: '地図', exact: true }).click();
  expect(await page.evaluate(() => window.scrollY)).toBe(0);

  // リストへ戻り「一覧の位置へ移動」を押すとピン留めが解除され元の位置へスクロールし、先頭に戻るボタンで戻せる。
  await viewToggle(page).getByRole('button', { name: 'リスト', exact: true }).click();
  await expect(pinned).toBeVisible();
  await pinned.getByRole('button', { name: '一覧の位置へ移動', exact: true }).click();
  await expect(pinned).toHaveCount(0);
  await waitForFrames(page);
  await expect(selected).toBeInViewport({ ratio: 0.99 });
  const restoredOrder = await cards.evaluateAll((nodes) => nodes.map((node) => node.getAttribute('data-facility-id')));
  expect(restoredOrder).toEqual(initialOrder);
  expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(500);
  await expectClearOfViewToggle(page, selected, '移動後もカードが下部の表示切替に隠れない');
  await expect(scrollToTop).toBeVisible();
  await scrollToTop.click();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeLessThan(2);
  await expect(scrollToTop).toHaveCount(0);
});

test('mobile: 地図でヘッダーを隠した状態でもスクロール位置を維持してピン留めし、閉じるで解除できる', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  const cards = page.locator('article[data-facility-id]');
  await expect(cards).toHaveCount(data.facilities.length);
  const initialOrder = await cards.evaluateAll((nodes) => nodes.map((node) => node.getAttribute('data-facility-id')));
  const id = 'tsurumi-184308';

  const scrollToTop = page.getByRole('button', { name: '先頭に戻る', exact: true });
  await viewToggle(page).getByRole('button', { name: '地図', exact: true }).click();
  await expect(page.locator('[aria-busy]:has(> .maplibregl-map)')).toHaveAttribute('aria-busy', 'false');
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight - window.innerHeight));
  await expect(scrollToTop).toBeVisible();
  const collapsedScrollY = await page.evaluate(() => window.scrollY);
  expect(collapsedScrollY).toBeGreaterThan(50);

  await expectFacilityPinCount(page, data.facilities.length);
  await zoomToPin(page, id);
  await clickPin(page, id);

  await viewToggle(page).getByRole('button', { name: 'リスト', exact: true }).click();
  await waitForFrames(page);

  await expect(scrollToTop).toBeVisible();
  expect(Math.abs((await page.evaluate(() => window.scrollY)) - collapsedScrollY)).toBeLessThan(2);

  const pinned = page.getByRole('region', { name: '地図で選択中の施設', exact: true });
  await expect(pinned).toBeVisible();
  const selected = pinned.locator('article[aria-current="true"]');
  await expect(selected).toHaveAttribute('data-facility-id', id);
  await expect(selected).toBeInViewport({ ratio: 0.99 });

  await pinned.getByRole('button', { name: '閉じる', exact: true }).click();
  await expect(pinned).toHaveCount(0);
  await expect(scrollToTop).toBeVisible();
  expect(Math.abs((await page.evaluate(() => window.scrollY)) - collapsedScrollY)).toBeLessThan(2);
  const restoredOrder = await cards.evaluateAll((nodes) => nodes.map((node) => node.getAttribute('data-facility-id')));
  expect(restoredOrder).toEqual(initialOrder);
});

test('mobile: ピン留めされたカードの下までスクロールして別のカードを選んでも表示位置が跳ねない', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  const cards = page.locator('article[data-facility-id]');
  await expect(cards).toHaveCount(data.facilities.length);
  const id = 'tsurumi-184308';

  await viewToggle(page).getByRole('button', { name: '地図', exact: true }).click();
  await expect(page.locator('[aria-busy]:has(> .maplibregl-map)')).toHaveAttribute('aria-busy', 'false');
  await expectFacilityPinCount(page, data.facilities.length);
  await zoomToPin(page, id);
  await clickPin(page, id);

  await viewToggle(page).getByRole('button', { name: 'リスト', exact: true }).click();
  await waitForFrames(page);
  const pinned = page.getByRole('region', { name: '地図で選択中の施設', exact: true });
  await expect(pinned).toBeVisible();

  const other = cards.nth(5);
  const otherId = (await other.getAttribute('data-facility-id'))!;
  expect(otherId).not.toBe(id);
  await other.evaluate((node) => window.scrollTo(0, node.getBoundingClientRect().top + window.scrollY - 200));
  await waitForFrames(page, 4);
  const pinnedBox = await pinned.boundingBox();
  expect(pinnedBox!.y + pinnedBox!.height).toBeLessThanOrEqual(0);
  const beforeTop = (await other.boundingBox())!.y;

  await other.getByRole('heading').click();
  await expect(pinned).toHaveCount(0);
  const selected = page.locator('article[aria-current="true"]');
  await expect(selected).toHaveAttribute('data-facility-id', otherId);
  await waitForFrames(page, 4);
  const afterTop = (await selected.boundingBox())!.y;
  expect(Math.abs(afterTop - beforeTop)).toBeLessThan(2);
});

test('desktop: 一覧をスクロールすると先頭に戻るボタンが表示され、クリックで一覧の先頭に戻る', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  const list = page.getByRole('region', { name: '施設一覧', exact: true });
  await expect(list.getByRole('article')).toHaveCount(data.facilities.length);
  const scrollToTop = page.getByRole('button', { name: '先頭に戻る', exact: true });
  await expect(scrollToTop).toHaveCount(0);

  await list.evaluate((node) => {
    node.scrollTop = 2000;
  });
  await expect(scrollToTop).toBeVisible();
  await scrollToTop.click();
  await expect.poll(() => list.evaluate((node) => node.scrollTop)).toBe(0);
  await expect(scrollToTop).toHaveCount(0);
});
