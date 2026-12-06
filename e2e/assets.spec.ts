import { expect, test } from '@playwright/test';

for (const path of ['/assets/facilities-doesnotexist.json', '/foo']) {
  test(path + ' はHTMLへフォールバックせず404を返す', async ({ request }) => {
    const response = await request.get(path, { headers: { 'Sec-Fetch-Mode': 'cors' } });
    expect(response.status()).toBe(404);
    expect(await response.text()).not.toContain('id="root"');
    expect(response.headers()['x-content-type-options']).toBe('nosniff');
    expect(response.headers()['referrer-policy']).toBe('no-referrer');
    expect(response.headers()['content-security-policy']).toContain("default-src 'self'");
  });
}

for (const [path, contentType] of [
  ['/favicon.svg', 'image/svg+xml'],
  ['/apple-touch-icon.png', 'image/png'],
  ['/icon-192.png', 'image/png'],
  ['/icon-512.png', 'image/png'],
  ['/manifest.webmanifest', 'application/manifest+json'],
] as const) {
  test(path + ' をセキュリティヘッダー付きで配信する', async ({ request }) => {
    const response = await request.get(path);
    expect(response.status()).toBe(200);
    expect(response.headers()['content-type']).toContain(contentType);
    expect(response.headers()['x-content-type-options']).toBe('nosniff');
    expect(response.headers()['content-security-policy']).toContain("default-src 'self'");
    // ハッシュなしの URL なので、差し替えが届くよう immutable にしない。
    expect(response.headers()['cache-control'] ?? '').not.toContain('immutable');
  });
}
