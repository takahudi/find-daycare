import { FacilityTypeSchema, type FacilityType, type Licensing } from '../schema.ts';

export const FACILITY_TYPE_LABELS: Record<FacilityType, { label: string; filterLabel: string }> = {
  nursery: { label: '保育所', filterLabel: '保育所' },
  kodomoen: { label: '認定こども園', filterLabel: '認定こども園' },
  community: { label: '地域型保育事業', filterLabel: '地域型保育（0〜2歳）' },
  kigyo: { label: '企業主導型', filterLabel: '企業主導型' },
};

export const FACILITY_TYPES = FacilityTypeSchema.options;

export const LICENSING_LABELS: Record<Licensing, string> = {
  licensed: '認可',
  unlicensed: '認可外',
};

export interface FacilityTypeBadges {
  readonly primaryLabel: string;
  readonly detailLabel: string | null;
}

/** 詳細区分が種別名を含む（例: 幼保連携型認定こども園）なら、種別名と並べず詳細区分だけを主ラベルにする */
export function facilityTypeBadges(facilityType: FacilityType, detailType: string | null): FacilityTypeBadges {
  const typeLabel = FACILITY_TYPE_LABELS[facilityType].label;
  if (!detailType) return { primaryLabel: typeLabel, detailLabel: null };
  if (detailType.includes(typeLabel)) return { primaryLabel: detailType, detailLabel: null };
  return { primaryLabel: typeLabel, detailLabel: detailType };
}
