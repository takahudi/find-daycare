import type { Facility, FacilityType, Home } from '../schema';
import {
  matchesCloseTime,
  matchesHoursFlags,
  matchesQuery,
  matchesServices,
  type CloseTimeFilter,
  type OpenHoursFlag,
  type ServiceFilter,
} from './facility-filters';
import { distanceMeters } from './geo';
import { acceptsAny, vacancyCount } from './vacancy';
import { isNewlyOpen } from './vacancy-history';

export const SORT_KEYS = ['distance', 'vacancy', 'name'] as const;
export type SortKey = (typeof SORT_KEYS)[number];

const jaCollator = new Intl.Collator('ja');
// 企業主導型はふりがなの一次情報がないので施設名で並べる
const byName = (a: Facility, b: Facility) => jaCollator.compare(a.kana || a.name, b.kana || b.name);

export interface ListingOptions {
  ages: number[];
  wardIds: string[];
  facilityTypes: FacilityType[];
  onlyOpen: boolean;
  /** 前月は空きがなく今月は空きがある施設だけにする（選んだ年齢クラスで判定） */
  onlyNewlyOpen?: boolean;
  query: string;
  closeTime: CloseTimeFilter | null;
  hoursFlags: OpenHoursFlag[];
  services: ServiceFilter[];
  sort: SortKey;
  /** 指定すると他の絞り込みを無視し、この施設だけを並べる（候補リスト表示） */
  onlyIds?: readonly string[] | null;
}

export function listFacilities(facilities: Facility[], filters: ListingOptions, home: Home | null) {
  const { ages, wardIds, facilityTypes, onlyOpen, onlyNewlyOpen, query, closeTime, hoursFlags, services, sort, onlyIds } =
    filters;
  const wardSet = new Set(wardIds);
  const typeSet = new Set(facilityTypes);
  const distances = new Map(facilities.map((f) => [f.id, home ? distanceMeters(home, f) : null]));
  const vacancies = new Map(facilities.map((f) => [f.id, vacancyCount(f, ages)]));
  const distanceFor = (f: Facility) => distances.get(f.id) ?? null;
  const vacancyFor = (f: Facility) => vacancies.get(f.id) ?? vacancyCount(f, ages);
  const onlySet = onlyIds ? new Set(onlyIds) : null;
  const filtered = facilities.filter((f) =>
    onlySet
      ? onlySet.has(f.id)
      : wardSet.has(f.ward) &&
        typeSet.has(f.facilityType) &&
        acceptsAny(f, ages) &&
        (!onlyOpen || vacancyFor(f) > 0) &&
        (!onlyNewlyOpen || isNewlyOpen(f, ages)) &&
        matchesQuery(f, query) &&
        matchesCloseTime(f, closeTime) &&
        matchesHoursFlags(f, hoursFlags) &&
        matchesServices(f, services),
  );
  const comparators: Record<SortKey, (a: Facility, b: Facility) => number> = {
    distance: (a, b) => {
      const distanceA = distanceFor(a) ?? 0;
      const distanceB = distanceFor(b) ?? 0;
      return distanceA - distanceB || byName(a, b);
    },
    vacancy: (a, b) => vacancyFor(b) - vacancyFor(a) || byName(a, b),
    name: byName,
  };
  filtered.sort(comparators[sort]);
  return { visible: filtered, distanceOf: distanceFor, vacancyOf: vacancyFor };
}
