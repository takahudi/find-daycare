import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { googleMapsDirectionsUrl, walkingEstimates } from './walking.ts';
import type { WalkingCache } from './walking.ts';

const origin = { lat: 34.6823, lng: 135.4984 };
const destinations = [
  { lat: 34.6851, lng: 135.4962 },
  { lat: 34.6791, lng: 135.5032 },
  { lat: 34.6872, lng: 135.4911 },
];

const urlOf = (input: string | URL | Request) => (input instanceof Request ? input.url : input.toString());

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

function fakeCache() {
  const store = new Map<string, Response>();
  const cache: WalkingCache = {
    match: vi.fn(async (request: Request) => store.get(request.url)?.clone()),
    put: vi.fn(async (request: Request, response: Response) => {
      store.set(request.url, response);
    }),
  };
  return { cache, store };
}

function collectWaitUntil() {
  const pending: Promise<unknown>[] = [];
  return { waitUntil: (promise: Promise<unknown>) => void pending.push(promise), settle: () => Promise.all(pending) };
}

beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe('Google Maps Routes API', () => {
  it('computeRouteMatrix に WALK で1回だけ問い合わせ、所要時間と道のりを読む', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(async () =>
      json([
        // destinationIndex 0 は proto3 の JSON で省かれる
        { originIndex: 0, status: {}, distanceMeters: 300, duration: '210.5s' },
        { originIndex: 0, destinationIndex: 2, status: {}, distanceMeters: 95, duration: '60s' },
        { originIndex: 0, destinationIndex: 1, status: { code: 5, message: 'NOT_FOUND' } },
      ]),
    );
    const result = await walkingEstimates(origin, destinations, { fetch, googleMapsApiKey: 'test-key' });

    expect(fetch).toHaveBeenCalledTimes(1);
    const [url, init] = fetch.mock.calls[0];
    expect(url).toBe('https://routes.googleapis.com/distanceMatrix/v2:computeRouteMatrix');
    expect(init?.method).toBe('POST');
    expect(new Headers(init?.headers).get('X-Goog-Api-Key')).toBe('test-key');
    expect(new Headers(init?.headers).get('X-Goog-FieldMask')).toBe(
      'originIndex,destinationIndex,duration,distanceMeters,status',
    );
    expect(new Headers(init?.headers).get('Content-Type')).toBe('application/json');
    const body = JSON.parse(typeof init?.body === 'string' ? init.body : '');
    expect(body.travelMode).toBe('WALK');
    expect(body.origins).toEqual([{ waypoint: { location: { latLng: { latitude: origin.lat, longitude: origin.lng } } } }]);
    expect(body.destinations).toHaveLength(3);
    expect(body.destinations[2]).toEqual({ waypoint: { location: { latLng: { latitude: 34.6872, longitude: 135.4911 } } } });

    expect(result.source).toBe('google-routes');
    expect(result.estimates[0]).toMatchObject({ walkingMinutes: 4, walkingMeters: 300, source: 'google-routes' });
    expect(result.estimates[2]).toMatchObject({ walkingMinutes: 1, walkingMeters: 95, source: 'google-routes' });
    // 経路が見つからなかった施設は直線距離（80m/分）から見積もる
    const fallback = result.estimates[1];
    expect(fallback.source).toBe('straight-line-estimate');
    expect(fallback.walkingMeters).toBeNull();
    expect(fallback.walkingMinutes).toBe(Math.ceil(fallback.straightLineMeters / 80));
    expect(result.note).toContain('1件');
  });

  it('API キーが空白だけなら OSRM を使う', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(async () => json({ code: 'Ok', durations: [[60]], distances: [[70]] }));
    const result = await walkingEstimates(origin, destinations.slice(0, 1), { fetch, googleMapsApiKey: '  ' });
    expect(urlOf(fetch.mock.calls[0][0])).toContain('/table/v1/foot/');
    expect(result.source).toBe('osrm-foot');
  });
});

describe('OSRM の徒歩ルート', () => {
  it('既定の routed-foot に Table API で問い合わせ、出発地からの行だけを読む', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(async () =>
      json({ code: 'Ok', durations: [[600, null, 61]], distances: [[750.4, null, 90]] }),
    );
    const result = await walkingEstimates(origin, destinations, { fetch });

    const [url, init] = fetch.mock.calls[0];
    expect(url).toBe(
      'https://routing.openstreetmap.de/routed-foot/table/v1/foot/135.4984,34.6823;135.4962,34.6851;135.5032,34.6791;135.4911,34.6872?sources=0&destinations=1;2;3&annotations=duration,distance',
    );
    expect(new Headers(init?.headers).get('User-Agent')).toBe('osaka-hoiku-map-mcp/1.0 (+https://osaka.hoiku-map.com)');
    expect(result.source).toBe('osrm-foot');
    expect(result.estimates[0]).toMatchObject({ walkingMinutes: 10, walkingMeters: 750, source: 'osrm-foot' });
    expect(result.estimates[1]).toMatchObject({ walkingMeters: null, source: 'straight-line-estimate' });
    expect(result.estimates[2]).toMatchObject({ walkingMinutes: 2, walkingMeters: 90, source: 'osrm-foot' });
    expect(result.note).toContain('1件');
  });

  it('WALKING_ROUTER_URL で別の OSRM サーバーを使う', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(async () => json({ code: 'Ok', durations: [[120]], distances: [[150]] }));
    await walkingEstimates(origin, destinations.slice(0, 1), { fetch, osrmBaseUrl: 'https://router.example.test/osrm/' });
    expect(urlOf(fetch.mock.calls[0][0])).toMatch(/^https:\/\/router\.example\.test\/osrm\/table\/v1\/foot\/135\.4984,34\.6823;/);
  });
});

describe('キャッシュ', () => {
  it('同じ区間（小数4桁で同じ座標）は2回目に上流へ問い合わせない', async () => {
    const { cache, store } = fakeCache();
    const { waitUntil, settle } = collectWaitUntil();
    const fetch = vi.fn<typeof globalThis.fetch>(async () =>
      json({ code: 'Ok', durations: [[300, 420]], distances: [[380, 510]] }),
    );
    const first = await walkingEstimates(origin, destinations.slice(0, 2), { fetch, cache, waitUntil });
    await settle();
    expect(store.size).toBe(2);
    const [key, response] = [...store][0];
    expect(key).toBe('https://walking-cache.internal/v1/osrm-foot/34.6823,135.4984/34.6851,135.4962');
    expect(response.headers.get('Cache-Control')).toBe('public, max-age=604800');

    const nearby = { lat: origin.lat + 0.00001, lng: origin.lng - 0.00001 };
    const second = await walkingEstimates(nearby, destinations.slice(0, 2), { fetch, cache, waitUntil });
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(second.estimates.map((e) => [e.walkingMinutes, e.walkingMeters, e.source])).toEqual(
      first.estimates.map((e) => [e.walkingMinutes, e.walkingMeters, e.source]),
    );
  });

  it('キャッシュにない施設だけを問い合わせる', async () => {
    const { cache } = fakeCache();
    const { waitUntil, settle } = collectWaitUntil();
    const warm = vi.fn<typeof globalThis.fetch>(async () => json({ code: 'Ok', durations: [[300]], distances: [[380]] }));
    await walkingEstimates(origin, destinations.slice(0, 1), { fetch: warm, cache, waitUntil });
    await settle();

    const fetch = vi.fn<typeof globalThis.fetch>(async () => json({ code: 'Ok', durations: [[420]], distances: [[510]] }));
    const result = await walkingEstimates(origin, destinations.slice(0, 2), { fetch, cache, waitUntil });
    expect(urlOf(fetch.mock.calls[0][0])).toContain('foot/135.4984,34.6823;135.5032,34.6791?sources=0&destinations=1&');
    expect(result.estimates.map((e) => e.walkingMinutes)).toEqual([5, 7]);
  });

  it('キャッシュの読み書きに失敗しても徒歩ルートを返す', async () => {
    const cache: WalkingCache = {
      match: vi.fn(async () => {
        throw new Error('cache read failed');
      }),
      put: vi.fn(() => {
        throw new Error('cache write failed');
      }),
    };
    const fetch = vi.fn<typeof globalThis.fetch>(async () => json({ code: 'Ok', durations: [[300]], distances: [[380]] }));
    const result = await walkingEstimates(origin, destinations.slice(0, 1), { fetch, cache, waitUntil: () => {} });
    expect(result).toMatchObject({ source: 'osrm-foot', estimates: [{ walkingMinutes: 5, walkingMeters: 380 }] });
    expect(result.note).toBeUndefined();
  });
});

describe('上流の障害', () => {
  it.each([
    ['タイムアウト', async () => Promise.reject(new DOMException('signal timed out', 'TimeoutError'))],
    ['HTTP 503', async () => json({ message: 'busy' }, 503)],
    ['想定外の形の応答', async () => json({ code: 'NoTable' })],
  ])('%sなら全施設を直線距離からの見積もりに切り替えて理由を添える', async (_label, respond) => {
    const fetch = vi.fn<typeof globalThis.fetch>(respond);
    const result = await walkingEstimates(origin, destinations, { fetch });
    expect(result.source).toBe('straight-line-estimate');
    expect(result.note).toContain('直線距離');
    for (const estimate of result.estimates) {
      expect(estimate).toMatchObject({ walkingMeters: null, source: 'straight-line-estimate' });
      expect(estimate.walkingMinutes).toBe(Math.max(1, Math.ceil(estimate.straightLineMeters / 80)));
    }
  });

  it('Google の障害でも直線距離に切り替える', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(async () => json({ error: { code: 403 } }, 403));
    const result = await walkingEstimates(origin, destinations, { fetch, googleMapsApiKey: 'bad-key' });
    expect(result.source).toBe('straight-line-estimate');
    expect(result.estimates.every((e) => e.source === 'straight-line-estimate')).toBe(true);
  });
});

it('fetch を options のメソッドとして呼ばない（workerd の Illegal invocation を避ける）', async () => {
  const strictOsrm = vi.fn<typeof globalThis.fetch>(async function (this: unknown) {
    if (this !== undefined) throw new TypeError('Illegal invocation');
    return json({ code: 'Ok', durations: [[180]], distances: [[220]] });
  });
  const osrm = await walkingEstimates(origin, destinations.slice(0, 1), { fetch: strictOsrm });
  expect(osrm.source).toBe('osrm-foot');
  expect(osrm.estimates[0]).toMatchObject({ walkingMinutes: 3, walkingMeters: 220 });

  const strictGoogle = vi.fn<typeof globalThis.fetch>(async function (this: unknown) {
    if (this !== undefined) throw new TypeError('Illegal invocation');
    return json([{ originIndex: 0, destinationIndex: 0, status: {}, distanceMeters: 240, duration: '180s' }]);
  });
  const google = await walkingEstimates(origin, destinations.slice(0, 1), { fetch: strictGoogle, googleMapsApiKey: 'test-key' });
  expect(google.source).toBe('google-routes');
  expect(google.estimates[0]).toMatchObject({ walkingMinutes: 3, walkingMeters: 240 });
});

it('Google マップの徒歩ルート URL を作る', () => {
  expect(googleMapsDirectionsUrl(origin, destinations[0])).toBe(
    'https://www.google.com/maps/dir/?api=1&origin=34.6823,135.4984&destination=34.6851,135.4962&travelmode=walking',
  );
});
