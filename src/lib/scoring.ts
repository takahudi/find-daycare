// 大阪市「令和9年度 保育利用調整基準」のうち、就労・就労内定の基本点数と主な調整指数（scripts/seo/guide-content.ts の出典）。
export const HOUSEHOLD_TYPES = ['two-parent', 'single-parent'] as const;
export type HouseholdType = (typeof HOUSEHOLD_TYPES)[number];

export const WORK_STATUSES = ['working', 'offered'] as const;
export type WorkStatus = (typeof WORK_STATUSES)[number];

export type WorkHoursTier = '160+' | '120+' | '96+' | '64+' | '48+';

export interface ParentSituation {
  readonly status: WorkStatus;
  readonly hours: WorkHoursTier;
}

export const HOUSEHOLD_LABELS: Readonly<Record<HouseholdType, string>> = {
  'two-parent': 'ふたり親',
  'single-parent': 'ひとり親世帯等',
};

export const WORK_STATUS_LABELS: Readonly<Record<WorkStatus, string>> = { working: '就労', offered: '就労内定' };

interface BaseScoreTier {
  readonly hours: WorkHoursTier;
  readonly label: string;
  readonly working: number;
  readonly offered: number;
}

/** 父母それぞれの基本点数（各100点満点） */
export const BASE_SCORE_TIERS: readonly BaseScoreTier[] = [
  { hours: '160+', label: '月160時間以上', working: 100, offered: 90 },
  { hours: '120+', label: '月120時間以上', working: 90, offered: 80 },
  { hours: '96+', label: '月96時間以上', working: 80, offered: 70 },
  { hours: '64+', label: '月64時間以上', working: 70, offered: 60 },
  { hours: '48+', label: '月48時間以上', working: 60, offered: 50 },
];

/** ひとり親世帯等の本人の基本点数。就労は月64時間以上で100点・月48時間以上で90点、就労内定は月160時間以上で100点・月64時間以上で90点・月48時間以上で80点。 */
const SINGLE_PARENT_BASE_SCORES: Readonly<Record<WorkStatus, Readonly<Record<WorkHoursTier, number>>>> = {
  working: { '160+': 100, '120+': 100, '96+': 100, '64+': 100, '48+': 90 },
  offered: { '160+': 100, '120+': 90, '96+': 90, '64+': 90, '48+': 80 },
};

/** ひとり親世帯等は、もう1人分として100点を加える */
export const SINGLE_PARENT_BONUS = 100;

/** 転所希望は算出した基本点数に0.5を掛ける */
const TRANSFER_MULTIPLIER = 0.5;

interface AdjustmentOption {
  readonly id: string;
  readonly label: string;
  readonly points: number;
}

interface AdjustmentGroup {
  readonly id: string;
  readonly label: string;
  readonly short: string;
  readonly note?: string;
  readonly options: readonly [{ readonly id: 'none'; readonly label: string; readonly points: 0 }, ...AdjustmentOption[]];
}

const NONE = { id: 'none', label: '該当なし', points: 0 } as const;

/** 1つだけ選ぶ調整指数。先頭の none は0点。 */
export const ADJUSTMENT_GROUPS = [
  {
    id: 'siblings',
    label: '利用中のきょうだいと同じ施設を希望',
    short: 'きょうだいと同じ施設',
    options: [NONE, { id: 'one', label: '1人が利用中', points: 7 }, { id: 'two-or-more', label: '2人以上が利用中', points: 10 }],
  },
  {
    id: 'tanshinFunin',
    label: '単身赴任',
    short: '単身赴任',
    options: [NONE, { id: 'domestic', label: '国内', points: 6 }, { id: 'overseas', label: '国外', points: 8 }],
  },
  {
    id: 'unlicensedCare',
    label: '認可外保育施設等（企業主導型を除く）を週3日以上有償で利用',
    short: '認可外保育施設等の利用',
    options: [NONE, { id: 'under-6m', label: '6か月未満', points: 5 }, { id: 'over-6m', label: '6か月以上', points: 7 }],
  },
  {
    id: 'multiples',
    label: '双子以上の同時申込み',
    short: '双子以上の同時申込み',
    note: '三つ子以上は1人増えるごとに+1点',
    options: [
      NONE,
      { id: 'twins', label: '双子', points: 3 },
      { id: 'triplets', label: '三つ子', points: 4 },
      { id: 'quadruplets', label: '四つ子', points: 5 },
    ],
  },
] as const satisfies readonly AdjustmentGroup[];

/** 当てはまれば加点・減点する調整指数 */
export const ADJUSTMENT_TOGGLES = [
  {
    id: 'communityGrad',
    label: '地域型保育事業等の卒園児で、連携施設の優先内定がない',
    short: '地域型保育事業等の卒園児',
    points: 6,
  },
  { id: 'cohabitingRelative', label: '20歳以上65歳未満の同居親族に預けられる', short: '同居親族に預けられる', points: -7 },
  {
    id: 'nearbyGrandparent',
    label: 'おおむね1km圏内の65歳未満の別居祖父母等に預けられる（保育できない理由の証明なし）',
    short: '1km圏内の別居祖父母等',
    points: -3,
  },
  { id: 'declinedOffer', label: '正当な理由なく同じ年度内の内定を辞退した', short: '同じ年度内の内定辞退', points: -5 },
] as const satisfies readonly (AdjustmentOption & { readonly short: string })[];

type AdjustmentGroupDef = (typeof ADJUSTMENT_GROUPS)[number];
type AdjustmentChoices = { readonly [G in AdjustmentGroupDef as G['id']]: G['options'][number]['id'] };
type AdjustmentToggleId = (typeof ADJUSTMENT_TOGGLES)[number]['id'];

export type ScoreInput = (
  | { readonly household: 'two-parent'; readonly parent2: ParentSituation }
  | { readonly household: 'single-parent' }
) & {
  readonly parent1: ParentSituation;
  readonly transfer: boolean;
  readonly choices: AdjustmentChoices;
  readonly toggles: Readonly<Record<AdjustmentToggleId, boolean>>;
};

interface AppliedAdjustment {
  readonly id: string;
  readonly label: string;
  readonly points: number;
}

export interface ScoreBreakdown {
  readonly parent1Base: number;
  readonly parent2Base: number;
  readonly rawBase: number;
  readonly baseTotal: number;
  readonly transferApplied: boolean;
  readonly adjustmentTotal: number;
  readonly total: number;
  readonly appliedAdjustments: readonly AppliedAdjustment[];
}

export const DEFAULT_SCORE_INPUT: Extract<ScoreInput, { readonly household: 'two-parent' }> = {
  household: 'two-parent',
  parent1: { status: 'working', hours: '160+' },
  parent2: { status: 'working', hours: '160+' },
  transfer: false,
  choices: { siblings: 'none', tanshinFunin: 'none', unlicensedCare: 'none', multiples: 'none' },
  toggles: { communityGrad: false, cohabitingRelative: false, nearbyGrandparent: false, declinedOffer: false },
};

export function parentBaseScore(household: HouseholdType, parent: ParentSituation): number {
  if (household === 'single-parent') return SINGLE_PARENT_BASE_SCORES[parent.status][parent.hours];
  return BASE_SCORE_TIERS.find((tier) => tier.hours === parent.hours)![parent.status];
}

export function calculateScore(input: ScoreInput): ScoreBreakdown {
  const parent1Base = parentBaseScore(input.household, input.parent1);
  const parent2Base = input.household === 'two-parent' ? parentBaseScore('two-parent', input.parent2) : SINGLE_PARENT_BONUS;
  const rawBase = parent1Base + parent2Base;
  const baseTotal = input.transfer ? rawBase * TRANSFER_MULTIPLIER : rawBase;
  const appliedAdjustments: AppliedAdjustment[] = [
    ...ADJUSTMENT_GROUPS.flatMap((group) => {
      const options: readonly AdjustmentOption[] = group.options;
      const option = options.find((o) => o.id === input.choices[group.id])!;
      return option.points === 0 ? [] : [{ id: group.id, label: `${group.short}（${option.label}）`, points: option.points }];
    }),
    ...ADJUSTMENT_TOGGLES.filter((toggle) => input.toggles[toggle.id]).map(({ id, short, points }) => ({
      id,
      label: short,
      points,
    })),
  ];
  const adjustmentTotal = appliedAdjustments.reduce((sum, a) => sum + a.points, 0);
  return {
    parent1Base,
    parent2Base,
    rawBase,
    baseTotal,
    transferApplied: input.transfer,
    adjustmentTotal,
    total: baseTotal + adjustmentTotal,
    appliedAdjustments,
  };
}

export const formatPoints = (points: number) => `${points}点`;

export const formatSignedPoints = (points: number) => `${points < 0 ? '-' : '+'}${Math.abs(points)}点`;

/** 基本点数の内訳。例：「保護者1 100点＋保護者2 100点」「（本人 90点＋ひとり親世帯等 100点）×0.5（転所希望）」 */
export function describeBase(input: ScoreInput, score: ScoreBreakdown): string {
  const parts =
    input.household === 'two-parent'
      ? `保護者1 ${formatPoints(score.parent1Base)}＋保護者2 ${formatPoints(score.parent2Base)}`
      : `本人 ${formatPoints(score.parent1Base)}＋ひとり親世帯等 ${formatPoints(score.parent2Base)}`;
  return score.transferApplied ? `（${parts}）×${TRANSFER_MULTIPLIER}（転所希望）` : parts;
}
