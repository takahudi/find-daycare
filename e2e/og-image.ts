import { expect, type APIRequestContext } from '@playwright/test';

/** ページの og:image が 1200×630 の PNG を指し、長期キャッシュつきで配信されていること */
export async function expectOgImage(request: APIRequestContext, html: string) {
  const url = html.match(/<meta property="og:image" content="([^"]+)" \/>/)?.[1];
  expect(url).toMatch(/^https:\/\/osaka\.hoiku-map\.com\/assets\/og-[0-9a-f]{8}\.png$/);
  expect(html).toContain('<meta property="og:image:width" content="1200" />');
  expect(html).toContain('<meta property="og:image:height" content="630" />');
  expect(html).toMatch(
    /<meta property="og:image:alt" content="大阪市の保育園 空き状況マップ（全24区・[\d,]+施設・空きあり[\d,]+施設）" \/>/,
  );
  expect(html).toContain('<meta name="twitter:card" content="summary_large_image" />');

  const response = await request.get(new URL(url!).pathname);
  expect(response.status()).toBe(200);
  expect(response.headers()['content-type']).toBe('image/png');
  expect(response.headers()['cache-control']).toContain('immutable');
  const png = await response.body();
  expect([...png.subarray(0, 8)]).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  expect(png.toString('latin1', 12, 16)).toBe('IHDR');
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1200, 630]);
}
