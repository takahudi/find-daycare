import * as v from 'valibot';
import { OSAKA_STATIONS, type StationPreset } from '../../src/features/home/stations.ts';
import { normalizeSearchText } from '../../src/lib/facility-filters.ts';
import { geocode } from '../../src/lib/geo.ts';
import { inOsakaCity } from '../../src/schema.ts';
import { ToolError } from './tool-error.ts';

export const OriginInputSchema = v.strictObject({
  station: v.optional(v.pipe(v.string(), v.trim(), v.nonEmpty('station は空でない文字列が必要です'))),
  address: v.optional(v.pipe(v.string(), v.trim(), v.nonEmpty('address は空でない文字列が必要です'))),
  lat: v.optional(v.number()),
  lng: v.optional(v.number()),
  label: v.optional(v.pipe(v.string(), v.trim(), v.nonEmpty())),
});

export type OriginInput = v.InferOutput<typeof OriginInputSchema>;

export const ORIGIN_JSON_SCHEMA = {
  type: 'object',
  description:
    '出発地（自宅・駅など）。station（大阪市内の駅名）、address（大阪市内の住所）、lat と lng（WGS84）のいずれかを指定する。',
  properties: {
    station: { type: 'string', description: '駅名。例: 本町、梅田駅、なんば' },
    address: { type: 'string', description: '大阪市内の住所。例: 西区北堀江1丁目' },
    lat: { type: 'number', description: '緯度（lng と一緒に指定）' },
    lng: { type: 'number', description: '経度（lat と一緒に指定）' },
    label: { type: 'string', description: '出発地の表示名（任意）' },
  },
  additionalProperties: false,
} as const;

export interface ResolvedOrigin {
  lat: number;
  lng: number;
  label: string;
  resolvedBy: 'station' | 'address' | 'coordinates';
}

export interface OriginDeps {
  fetch: typeof fetch;
  wardNames: string[];
}

const GEOCODE_TIMEOUT_MS = 4500;

const stationIndex = OSAKA_STATIONS.map((station) => ({
  station,
  keys: [station.id, normalizeSearchText(station.name), normalizeSearchText(station.kana)],
}));

const stationLabel = (s: StationPreset) => `${s.name}駅`;

function findStation(query: string): StationPreset {
  const key = normalizeSearchText(query.trim()).replace(/駅$/, '');
  const exact = stationIndex.filter(({ keys }) => keys.includes(key));
  if (exact.length > 0) return exact[0].station;
  for (const matches of [
    stationIndex.filter(({ keys }) => keys.some((k) => k.startsWith(key))),
    stationIndex.filter(({ keys }) => keys.some((k) => k.includes(key))),
  ]) {
    if (matches.length === 1) return matches[0].station;
    if (matches.length > 1)
      throw new ToolError(
        `駅「${query}」に当てはまる駅が複数あります（${matches
          .slice(0, 8)
          .map((m) => stationLabel(m.station))
          .join('、')}）。駅名をもう少し詳しく指定してください。`,
      );
  }
  throw new ToolError(`駅「${query}」は大阪市内の駅一覧にありません。address か lat・lng で出発地を指定してください。`);
}

export async function resolveOrigin(input: OriginInput, deps: OriginDeps): Promise<ResolvedOrigin> {
  const hasLat = input.lat !== undefined;
  const hasLng = input.lng !== undefined;
  if (hasLat !== hasLng) throw new ToolError('lat と lng は両方を指定してください。');
  if (input.station) {
    const station = findStation(input.station);
    return { lat: station.lat, lng: station.lng, label: input.label ?? stationLabel(station), resolvedBy: 'station' };
  }
  if (input.lat !== undefined && input.lng !== undefined) {
    const point = { lat: input.lat, lng: input.lng };
    if (!inOsakaCity(point)) throw new ToolError('lat・lng が大阪市内の範囲外です。大阪市内の地点を指定してください。');
    return { ...point, label: input.label ?? '指定した地点', resolvedBy: 'coordinates' };
  }
  if (input.address) {
    try {
      const home = await geocode(input.address, deps.wardNames, AbortSignal.timeout(GEOCODE_TIMEOUT_MS), deps.fetch);
      return { lat: home.lat, lng: home.lng, label: input.label ?? home.label, resolvedBy: 'address' };
    } catch (error) {
      if (error instanceof Error && error.name === 'TimeoutError')
        throw new ToolError('住所検索が時間内に終わりませんでした。station か lat・lng で出発地を指定してください。');
      // geocode の Error は利用者向けの文言を持つ。通信エラー（TypeError など）はそのまま見せない
      if (error instanceof Error && error.constructor === Error) throw new ToolError(error.message);
      throw new ToolError('住所を検索できませんでした。station か lat・lng で出発地を指定してください。');
    }
  }
  throw new ToolError('出発地には station、address、lat と lng のいずれかを指定してください。');
}
