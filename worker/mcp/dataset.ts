import rawDataset from '../../src/data/facilities.json' with { type: 'json' };
import { LICENSING_BY_FACILITY_TYPE, type Dataset, type Facility, type FacilityType } from '../../src/schema.ts';

function isFacilityType(value: string): value is FacilityType {
  return Object.hasOwn(LICENSING_BY_FACILITY_TYPE, value);
}

let cached: Dataset | undefined;

// ビルド時と src/schema.test.ts で DatasetSchema 検証済みの静的 JSON。
// Workers 無料枠（CPU 10ms 上限）のコールドスタートを避けるため、実行時は型を狭める最小限の変換だけ行う。
export function getDataset(): Dataset {
  if (cached) return cached;
  const facilities: Facility[] = rawDataset.facilities.map((f) => {
    if (!isFacilityType(f.facilityType)) throw new Error(`未知の施設種別: ${f.facilityType}`);
    return { ...f, facilityType: f.facilityType, licensing: LICENSING_BY_FACILITY_TYPE[f.facilityType] };
  });
  cached = { ...rawDataset, facilities };
  return cached;
}
