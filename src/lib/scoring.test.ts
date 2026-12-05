import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SCORE_INPUT,
  calculateScore,
  describeBase,
  formatSignedPoints,
  type ParentSituation,
  type ScoreInput,
  type WorkHoursTier,
  type WorkStatus,
} from './scoring.ts';

const parent = (status: WorkStatus, hours: WorkHoursTier): ParentSituation => ({ status, hours });

const twoParent = (p1: ParentSituation, p2: ParentSituation, extra: Partial<ScoreInput> = {}): ScoreInput => ({
  ...DEFAULT_SCORE_INPUT,
  household: 'two-parent',
  parent1: p1,
  parent2: p2,
  ...extra,
});

const singleParent = (p1: ParentSituation, extra: Partial<ScoreInput> = {}): ScoreInput => ({
  ...DEFAULT_SCORE_INPUT,
  household: 'single-parent',
  parent1: p1,
  ...extra,
});

describe('calculateScore', () => {
  it('既定はふたり親・ともに月160時間以上の就労で200点', () => {
    expect(calculateScore(DEFAULT_SCORE_INPUT)).toEqual({
      parent1Base: 100,
      parent2Base: 100,
      rawBase: 200,
      baseTotal: 200,
      transferApplied: false,
      adjustmentTotal: 0,
      total: 200,
      appliedAdjustments: [],
    });
  });

  it.each([
    ['160+', 100, 90],
    ['120+', 90, 80],
    ['96+', 80, 70],
    ['64+', 70, 60],
    ['48+', 60, 50],
  ] as const)('ふたり親の月%s時間は就労%i点・就労内定%i点', (hours, working, offered) => {
    const score = calculateScore(twoParent(parent('working', hours), parent('offered', hours)));
    expect([score.parent1Base, score.parent2Base, score.total]).toEqual([working, offered, working + offered]);
  });

  it.each([
    ['working', '160+', 100],
    ['working', '120+', 100],
    ['working', '96+', 100],
    ['working', '64+', 100],
    ['working', '48+', 90],
    ['offered', '160+', 100],
    ['offered', '120+', 90],
    ['offered', '96+', 90],
    ['offered', '64+', 90],
    ['offered', '48+', 80],
  ] as const)('ひとり親世帯等の%s・月%s時間は本人%i点＋100点', (status, hours, own) => {
    const score = calculateScore(singleParent(parent(status, hours)));
    expect([score.parent1Base, score.parent2Base, score.total]).toEqual([own, 100, own + 100]);
  });

  it('転所希望は基本点数だけを0.5倍し、調整指数はそのまま足す', () => {
    const score = calculateScore(
      twoParent(parent('working', '120+'), parent('offered', '64+'), {
        transfer: true,
        choices: { ...DEFAULT_SCORE_INPUT.choices, siblings: 'one' },
      }),
    );
    expect(score).toMatchObject({ rawBase: 150, baseTotal: 75, transferApplied: true, adjustmentTotal: 7, total: 82 });
    expect(calculateScore(singleParent(parent('working', '48+'), { transfer: true })).total).toBe(95);
  });

  it.each([
    ['siblings', 'one', 7],
    ['siblings', 'two-or-more', 10],
    ['tanshinFunin', 'domestic', 6],
    ['tanshinFunin', 'overseas', 8],
    ['unlicensedCare', 'under-6m', 5],
    ['unlicensedCare', 'over-6m', 7],
    ['multiples', 'twins', 3],
    ['multiples', 'triplets', 4],
    ['multiples', 'quadruplets', 5],
  ] as const)('%s=%s は%i点を加える', (group, choice, points) => {
    const score = calculateScore({ ...DEFAULT_SCORE_INPUT, choices: { ...DEFAULT_SCORE_INPUT.choices, [group]: choice } });
    expect(score.adjustmentTotal).toBe(points);
    expect(score.total).toBe(200 + points);
    expect(score.appliedAdjustments).toEqual([expect.objectContaining({ id: group, points })]);
  });

  it.each([
    ['communityGrad', 6],
    ['cohabitingRelative', -7],
    ['nearbyGrandparent', -3],
    ['declinedOffer', -5],
  ] as const)('%s は%i点', (toggle, points) => {
    const score = calculateScore({ ...DEFAULT_SCORE_INPUT, toggles: { ...DEFAULT_SCORE_INPUT.toggles, [toggle]: true } });
    expect(score.total).toBe(200 + points);
    expect(score.appliedAdjustments).toEqual([expect.objectContaining({ id: toggle, points })]);
  });

  it('加点と減点をすべて合計する', () => {
    const score = calculateScore(
      twoParent(parent('working', '96+'), parent('working', '64+'), {
        choices: { siblings: 'two-or-more', tanshinFunin: 'overseas', unlicensedCare: 'over-6m', multiples: 'triplets' },
        toggles: { communityGrad: true, cohabitingRelative: true, nearbyGrandparent: true, declinedOffer: true },
      }),
    );
    expect(score.adjustmentTotal).toBe(10 + 8 + 7 + 4 + 6 - 7 - 3 - 5);
    expect(score.total).toBe(150 + 20);
    expect(score.appliedAdjustments.map((a) => a.label)).toEqual([
      'きょうだいと同じ施設（2人以上が利用中）',
      '単身赴任（国外）',
      '認可外保育施設等の利用（6か月以上）',
      '双子以上の同時申込み（三つ子）',
      '地域型保育事業等の卒園児',
      '同居親族に預けられる',
      '1km圏内の別居祖父母等',
      '同じ年度内の内定辞退',
    ]);
  });
});

describe('表示用の文字列', () => {
  it('基本点数の内訳を世帯区分と転所希望に応じて書く', () => {
    const two = twoParent(parent('working', '160+'), parent('offered', '48+'));
    expect(describeBase(two, calculateScore(two))).toBe('保護者1 100点＋保護者2 50点');
    const single = singleParent(parent('working', '48+'), { transfer: true });
    expect(describeBase(single, calculateScore(single))).toBe('（本人 90点＋ひとり親世帯等 100点）×0.5（転所希望）');
  });

  it('調整指数は符号つきで書く', () => {
    expect([formatSignedPoints(0), formatSignedPoints(7), formatSignedPoints(-3)]).toEqual(['+0点', '+7点', '-3点']);
  });
});
