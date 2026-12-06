import { describe, expect, it } from 'vitest';
import { FACILITY_TYPES } from '../../lib/facility-labels';
import { getActiveCollapsibleFilters } from './active-filters';

const wards = [
  { id: 'chuo', name: '中央区' },
  { id: 'kita', name: '北区' },
  { id: 'tennoji', name: '天王寺区' },
];

const defaults = {
  query: '',
  wards,
  wardIds: wards.map((w) => w.id),
  facilityTypes: [...FACILITY_TYPES],
  closeTime: null,
  hoursFlags: [],
  services: [],
  hasVacancyHistory: true,
  onlyNewlyOpen: false,
};

describe('モバイルで畳まれる適用中の絞り込み', () => {
  it('既定の状態では何も返さない', () => {
    expect(getActiveCollapsibleFilters(defaults)).toEqual([]);
  });

  it('前後の空白だけの検索語は適用中とみなさない', () => {
    expect(getActiveCollapsibleFilters({ ...defaults, query: '  ' })).toEqual([]);
  });

  it('すべて適用中なら表示順に並べ、解除ラベルを付ける', () => {
    expect(
      getActiveCollapsibleFilters({
        ...defaults,
        query: ' さくら ',
        wardIds: ['kita'],
        facilityTypes: ['nursery'],
        closeTime: '20:00',
        onlyNewlyOpen: true,
      }),
    ).toEqual([
      { kind: 'query', label: '検索: さくら', clearLabel: '施設名の検索を解除' },
      { kind: 'ward', label: '区: 北区', clearLabel: '区の絞り込みを解除' },
      { kind: 'type', label: '種別: 保育所', clearLabel: '種別の絞り込みを解除' },
      { kind: 'detail', label: '条件: 20:00以降', clearLabel: '条件の絞り込みを解除' },
      { kind: 'newlyOpen', label: '新規空きのみ', clearLabel: '新規空きのみを解除' },
    ]);
  });

  it('区や種別を全解除した状態も適用中として未選択を示す', () => {
    const labels = getActiveCollapsibleFilters({ ...defaults, wardIds: [], facilityTypes: [] }).map((item) => item.label);
    expect(labels).toEqual(['区: 未選択', '種別: 未選択']);
  });

  it('区が1つしかないページでは区を適用中に含めない', () => {
    expect(getActiveCollapsibleFilters({ ...defaults, wards: [wards[0]], wardIds: [] })).toEqual([]);
  });

  it('詳細条件が複数なら件数で示す', () => {
    const [item] = getActiveCollapsibleFilters({ ...defaults, hoursFlags: ['saturday'], services: ['extended', 'sick'] });
    expect(item.label).toBe('条件: 3件');
  });

  it('前月の記録がなければ新規空きのみを適用中に含めない', () => {
    expect(getActiveCollapsibleFilters({ ...defaults, hasVacancyHistory: false, onlyNewlyOpen: true })).toEqual([]);
  });
});
