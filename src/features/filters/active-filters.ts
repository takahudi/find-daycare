import type { FacilityType, Ward } from '../../schema';
import { FACILITY_TYPES } from '../../lib/facility-labels';
import {
  CLOSE_TIME_FILTER_DEFINITIONS,
  OPEN_HOURS_FLAG_DEFINITIONS,
  SERVICE_FILTER_DEFINITIONS,
  type CloseTimeFilter,
  type OpenHoursFlag,
  type ServiceFilter,
} from '../../lib/facility-filters';
import { formatFacilityTypeSummary } from './facility-type-summary';
import { formatWardSummary } from './ward-summary';

export type ActiveFilterKind = 'query' | 'ward' | 'type' | 'detail' | 'newlyOpen';

export interface ActiveFilterItem {
  kind: ActiveFilterKind;
  label: string;
  clearLabel: string;
}

interface DetailSelection {
  closeTime: CloseTimeFilter | null;
  hoursFlags: readonly OpenHoursFlag[];
  services: readonly ServiceFilter[];
}

export function detailFilterLabels({ closeTime, hoursFlags, services }: DetailSelection): string[] {
  return [
    ...(closeTime ? [CLOSE_TIME_FILTER_DEFINITIONS[closeTime].label] : []),
    ...hoursFlags.map((flag) => OPEN_HOURS_FLAG_DEFINITIONS[flag].label),
    ...services.map((service) => SERVICE_FILTER_DEFINITIONS[service].label),
  ];
}

export function formatDetailSummary(labels: readonly string[]): string {
  if (labels.length === 0) return '指定なし';
  if (labels.length === 1) return labels[0];
  return `${labels.length}件`;
}

interface CollapsibleFilterState extends DetailSelection {
  query: string;
  wards: readonly Pick<Ward, 'id' | 'name'>[];
  wardIds: readonly string[];
  facilityTypes: readonly FacilityType[];
  hasVacancyHistory: boolean;
  onlyNewlyOpen: boolean;
}

/** モバイルで「絞り込み」に畳まれる条件のうち、既定値から外れているものを表示順に返す。 */
export function getActiveCollapsibleFilters(state: CollapsibleFilterState): ActiveFilterItem[] {
  const items: ActiveFilterItem[] = [];
  const query = state.query.trim();
  if (query !== '') {
    items.push({ kind: 'query', label: `検索: ${query}`, clearLabel: '施設名の検索を解除' });
  }
  if (state.wards.length > 1 && state.wardIds.length < state.wards.length) {
    items.push({
      kind: 'ward',
      label: `区: ${formatWardSummary(state.wards, state.wardIds)}`,
      clearLabel: '区の絞り込みを解除',
    });
  }
  if (state.facilityTypes.length < FACILITY_TYPES.length) {
    items.push({
      kind: 'type',
      label: `種別: ${formatFacilityTypeSummary(state.facilityTypes)}`,
      clearLabel: '種別の絞り込みを解除',
    });
  }
  const detailLabels = detailFilterLabels(state);
  if (detailLabels.length > 0) {
    items.push({
      kind: 'detail',
      label: `条件: ${formatDetailSummary(detailLabels)}`,
      clearLabel: '条件の絞り込みを解除',
    });
  }
  if (state.hasVacancyHistory && state.onlyNewlyOpen) {
    items.push({ kind: 'newlyOpen', label: '新規空きのみ', clearLabel: '新規空きのみを解除' });
  }
  return items;
}
