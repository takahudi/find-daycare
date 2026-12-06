import { describe, expect, it } from 'vitest';
import { facilityTypeBadges } from './facility-labels';

describe('facilityTypeBadges', () => {
  it('詳細区分がなければ種別名だけを返す', () => {
    expect(facilityTypeBadges('kigyo', null)).toEqual({ primaryLabel: '企業主導型', detailLabel: null });
  });

  it('詳細区分が種別名と同じなら1つにまとめる', () => {
    expect(facilityTypeBadges('nursery', '保育所')).toEqual({ primaryLabel: '保育所', detailLabel: null });
  });

  it.each([
    ['kodomoen', '幼保連携型認定こども園'],
    ['nursery', '保育所(分園)'],
  ] as const)('詳細区分が種別名を含むなら詳細区分だけを返す（%s: %s）', (facilityType, detailType) => {
    expect(facilityTypeBadges(facilityType, detailType)).toEqual({ primaryLabel: detailType, detailLabel: null });
  });

  it('詳細区分が種別名を含まなければ両方を返す', () => {
    expect(facilityTypeBadges('community', '小規模保育事業者―A型')).toEqual({
      primaryLabel: '地域型保育事業',
      detailLabel: '小規模保育事業者―A型',
    });
  });
});
