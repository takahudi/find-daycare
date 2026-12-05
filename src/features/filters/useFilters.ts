import { useQueryStates } from 'nuqs';
import type { FacilityType } from '../../schema';
import { FACILITY_TYPES } from '../../lib/facility-labels';
import { AGES } from '../../lib/vacancy';
import {
  OPEN_HOURS_FLAGS,
  SERVICE_FILTERS,
  type CloseTimeFilter,
  type OpenHoursFlag,
  type ServiceFilter,
} from '../../lib/facility-filters';
import type { SortKey } from '../../lib/list-facilities';
import { createFilterParsers } from './query-state';

export const toggleSelection = <T>(list: T[], value: T, values: readonly T[]) =>
  values.filter((candidate) => (candidate === value ? !list.includes(candidate) : list.includes(candidate)));

export function useFilters(initial: { wardIds: string[]; sort: SortKey }) {
  const [query, setQuery] = useQueryStates(createFilterParsers(initial.wardIds));
  const sort = query.sort === 'distance' && initial.sort !== 'distance' ? 'vacancy' : (query.sort ?? initial.sort);
  return {
    ages: query.age,
    wardIds: query.ward,
    facilityTypes: query.type,
    onlyOpen: query.open,
    onlyNewlyOpen: query.new,
    query: query.q,
    closeTime: query.close,
    hoursFlags: query.hours,
    services: query.service,
    sort,
    toggleAge: (age: number) => void setQuery((current) => ({ age: toggleSelection(current.age, age, AGES) })),
    toggleWard: (wardId: string) =>
      void setQuery((current) => ({ ward: toggleSelection(current.ward, wardId, initial.wardIds) })),
    selectAllWards: () => void setQuery({ ward: initial.wardIds }),
    clearWards: () => void setQuery({ ward: [] }),
    toggleFacilityType: (facilityType: FacilityType) =>
      void setQuery((current) => ({ type: toggleSelection(current.type, facilityType, FACILITY_TYPES) })),
    selectAllFacilityTypes: () => void setQuery({ type: [...FACILITY_TYPES] }),
    clearFacilityTypes: () => void setQuery({ type: [] }),
    setOnlyOpen: (value: boolean) => void setQuery({ open: value }),
    setOnlyNewlyOpen: (value: boolean) => void setQuery({ new: value }),
    setQueryText: (value: string) => void setQuery({ q: value.trim() ? value : null }),
    setCloseTime: (value: CloseTimeFilter) => void setQuery((current) => ({ close: current.close === value ? null : value })),
    toggleHoursFlag: (flag: OpenHoursFlag) =>
      void setQuery((current) => ({ hours: toggleSelection(current.hours, flag, OPEN_HOURS_FLAGS) })),
    toggleService: (service: ServiceFilter) =>
      void setQuery((current) => ({ service: toggleSelection(current.service, service, SERVICE_FILTERS) })),
    clearDetailFilters: () => void setQuery({ close: null, hours: null, service: null }),
    followDefaultSort: () => void setQuery({ sort: null }),
    setSort: (value: SortKey) => void setQuery({ sort: value === initial.sort ? null : value }),
  };
}
