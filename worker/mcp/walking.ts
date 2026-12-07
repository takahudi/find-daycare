import * as v from 'valibot';
import { distanceMeters, walkMinutes } from '../../src/lib/geo.ts';

export interface LatLng {
  lat: number;
  lng: number;
}

export type WalkingSource = 'google-routes' | 'osrm-foot' | 'straight-line-estimate';
type RoutedSource = Exclude<WalkingSource, 'straight-line-estimate'>;

export interface WalkingEstimate {
  walkingMinutes: number;
  walkingMeters: number | null;
  straightLineMeters: number;
  source: WalkingSource;
}

export interface WalkingBatchResult {
  estimates: WalkingEstimate[];
  source: WalkingSource;
  note?: string;
}

export interface WalkingCache {
  match(request: Request): Promise<Response | undefined>;
  put(request: Request, response: Response): Promise<void>;
}

export interface WalkingOptions {
  fetch: typeof fetch;
  googleMapsApiKey?: string;
  osrmBaseUrl?: string;
  cache?: WalkingCache;
  waitUntil?: (promise: Promise<unknown>) => void;
  timeoutMs?: number;
}

/** 1回の問い合わせで経路を求める施設の上限。Routes API の要素数と OSRM の URL 長を小さく保つ */
export const MAX_ROUTING_DESTINATIONS = 20;

const DEFAULT_OSRM_BASE_URL = 'https://routing.openstreetmap.de/routed-foot';
const USER_AGENT = 'osaka-hoiku-map-mcp/1.0 (+https://osaka.hoiku-map.com)';
const CACHE_ORIGIN = 'https://walking-cache.internal/v1';
const CACHE_CONTROL = 'public, max-age=604800';
const DEFAULT_TIMEOUT_MS = 8000;

/** 経路が見つかった区間。見つからなかった区間は null */
type Route = { minutes: number; meters: number } | null;

const toMinutes = (seconds: number) => Math.max(1, Math.ceil(seconds / 60));

const GoogleMatrixSchema = v.array(
  v.object({
    // proto3 の JSON は 0 を省くので、省略された添字は 0 とみなす
    originIndex: v.optional(v.number(), 0),
    destinationIndex: v.optional(v.number(), 0),
    duration: v.optional(v.pipe(v.string(), v.regex(/^\d+(\.\d+)?s$/))),
    distanceMeters: v.optional(v.number(), 0),
    status: v.optional(v.object({ code: v.optional(v.number()) })),
  }),
);

async function googleRoutes(origin: LatLng, destinations: readonly LatLng[], options: WalkingOptions, apiKey: string) {
  const waypoint = (p: LatLng) => ({ waypoint: { location: { latLng: { latitude: p.lat, longitude: p.lng } } } });
  const fetchFn = options.fetch;
  const response = await fetchFn('https://routes.googleapis.com/distanceMatrix/v2:computeRouteMatrix', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Goog-Api-Key': apiKey,
      'X-Goog-FieldMask': 'originIndex,destinationIndex,duration,distanceMeters,status',
    },
    body: JSON.stringify({ origins: [waypoint(origin)], destinations: destinations.map(waypoint), travelMode: 'WALK' }),
    signal: AbortSignal.timeout(options.timeoutMs ?? DEFAULT_TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`Routes API HTTP ${response.status}`);
  const routes: Route[] = destinations.map(() => null);
  for (const el of v.parse(GoogleMatrixSchema, await response.json())) {
    if (
      el.status?.code ||
      el.duration === undefined ||
      el.originIndex !== 0 ||
      el.destinationIndex < 0 ||
      el.destinationIndex >= routes.length
    )
      continue;
    routes[el.destinationIndex] = { minutes: toMinutes(Number.parseFloat(el.duration)), meters: el.distanceMeters };
  }
  return routes;
}

const OsrmTableSchema = v.object({
  code: v.literal('Ok'),
  durations: v.tuple([v.array(v.nullable(v.number()))]),
  distances: v.tuple([v.array(v.nullable(v.number()))]),
});

async function osrmRoutes(origin: LatLng, destinations: readonly LatLng[], options: WalkingOptions) {
  const base = (options.osrmBaseUrl || DEFAULT_OSRM_BASE_URL).replace(/\/+$/, '');
  const coordinates = [origin, ...destinations].map((p) => `${p.lng},${p.lat}`).join(';');
  const targets = destinations.map((_, i) => i + 1).join(';');
  const fetchFn = options.fetch;
  const response = await fetchFn(
    `${base}/table/v1/foot/${coordinates}?sources=0&destinations=${targets}&annotations=duration,distance`,
    { headers: { 'User-Agent': USER_AGENT }, signal: AbortSignal.timeout(options.timeoutMs ?? DEFAULT_TIMEOUT_MS) },
  );
  if (!response.ok) throw new Error(`OSRM HTTP ${response.status}`);
  const table = v.parse(OsrmTableSchema, await response.json());
  return destinations.map((_, i): Route => {
    const seconds = table.durations[0][i];
    const meters = table.distances[0][i];
    return seconds == null || meters == null ? null : { minutes: toMinutes(seconds), meters: Math.round(meters) };
  });
}

const CachedRouteSchema = v.object({ minutes: v.number(), meters: v.number() });

const round = (p: LatLng) => `${p.lat.toFixed(4)},${p.lng.toFixed(4)}`;
const cacheKey = (source: RoutedSource, origin: LatLng, dest: LatLng) =>
  new Request(`${CACHE_ORIGIN}/${source}/${round(origin)}/${round(dest)}`);

async function readCache(cache: WalkingCache, key: Request): Promise<Route> {
  try {
    const hit = await cache.match(key);
    if (!hit?.ok) return null;
    const parsed = v.safeParse(CachedRouteSchema, await hit.json());
    return parsed.success ? parsed.output : null;
  } catch {
    return null;
  }
}

function writeCache(options: WalkingOptions, key: Request, route: NonNullable<Route>) {
  const cache = options.cache;
  if (!cache) return;
  const response = new Response(JSON.stringify(route), {
    headers: { 'Content-Type': 'application/json', 'Cache-Control': CACHE_CONTROL },
  });
  let write: Promise<void>;
  try {
    write = cache.put(key, response).catch(() => {});
  } catch {
    return;
  }
  options.waitUntil?.(write);
}

const FALLBACK_NOTE =
  '徒歩ルートを取得できなかったため、直線距離から徒歩時間を見積もりました（80m/分）。実際の道のりより短めに出ることがあります。';

/**
 * 出発地から各施設までの徒歩時間と道のりを、まとめて1回の問い合わせで求める。
 * GOOGLE_MAPS_API_KEY があれば Google Maps Routes API、なければ OSRM の徒歩ルートを使い、
 * 取得できなかった施設は直線距離からの見積もりに置き換える。
 */
export async function walkingEstimates(
  origin: LatLng,
  destinations: readonly LatLng[],
  options: WalkingOptions,
): Promise<WalkingBatchResult> {
  const apiKey = options.googleMapsApiKey?.trim();
  const source: RoutedSource = apiKey ? 'google-routes' : 'osrm-foot';
  const straight = destinations.map((d) => Math.round(distanceMeters(origin, d)));
  const keys = destinations.map((d) => cacheKey(source, origin, d));
  const cache = options.cache;
  const routes: Route[] = cache ? await Promise.all(keys.map((key) => readCache(cache, key))) : destinations.map(() => null);

  const missing = routes.flatMap((route, i) => (route ? [] : [i]));
  let failed = false;
  if (missing.length > 0) {
    const targets = missing.map((i) => destinations[i]);
    try {
      const fetched = apiKey ? await googleRoutes(origin, targets, options, apiKey) : await osrmRoutes(origin, targets, options);
      fetched.forEach((route, j) => {
        if (!route) return;
        routes[missing[j]] = route;
        writeCache(options, keys[missing[j]], route);
      });
    } catch (error) {
      failed = true;
      console.warn('徒歩ルートを取得できませんでした', error);
    }
  }

  const estimates = destinations.map((_, i): WalkingEstimate => {
    const route = routes[i];
    return route
      ? { walkingMinutes: route.minutes, walkingMeters: route.meters, straightLineMeters: straight[i], source }
      : {
          walkingMinutes: walkMinutes(straight[i]),
          walkingMeters: null,
          straightLineMeters: straight[i],
          source: 'straight-line-estimate',
        };
  });
  const fallbackCount = estimates.filter((e) => e.source === 'straight-line-estimate').length;
  if (destinations.length > 0 && fallbackCount === destinations.length)
    return { estimates, source: 'straight-line-estimate', note: FALLBACK_NOTE };
  if (fallbackCount > 0)
    return {
      estimates,
      source,
      note: `${fallbackCount}件の施設は${failed ? '徒歩ルートを取得できなかった' : '徒歩ルートが見つからなかった'}ため、直線距離から徒歩時間を見積もりました（80m/分）。`,
    };
  return { estimates, source };
}

export const googleMapsDirectionsUrl = (origin: LatLng, dest: LatLng) =>
  `https://www.google.com/maps/dir/?api=1&origin=${origin.lat},${origin.lng}&destination=${dest.lat},${dest.lng}&travelmode=walking`;
