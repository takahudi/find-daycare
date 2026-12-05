// 申込みガイドの点数シミュレーター（scripts/seo/guide-page.ts の renderScoreCalculator が出すフォーム）を動かす。
import {
  ADJUSTMENT_GROUPS,
  BASE_SCORE_TIERS,
  HOUSEHOLD_TYPES,
  WORK_STATUSES,
  calculateScore,
  describeBase,
  formatPoints,
  formatSignedPoints,
  parentBaseScore,
  type ParentSituation,
  type ScoreInput,
} from '../lib/scoring.ts';

const HOURS = BASE_SCORE_TIERS.map((tier) => tier.hours);

function pick<T extends string>(data: FormData, name: string, allowed: readonly T[]): T {
  const value = data.get(name);
  const match = allowed.find((candidate) => candidate === value);
  if (match === undefined) throw new Error(`点数シミュレーターの ${name} が不正です: ${typeof value === 'string' ? value : ''}`);
  return match;
}

const choiceIds = <T extends string>(options: readonly { readonly id: T }[]) => options.map((option) => option.id);

function readInput(data: FormData): ScoreInput {
  const parent = (slot: string): ParentSituation => ({
    status: pick(data, `${slot}-status`, WORK_STATUSES),
    hours: pick(data, `${slot}-hours`, HOURS),
  });
  const [siblings, tanshinFunin, unlicensedCare, multiples] = ADJUSTMENT_GROUPS;
  const common = {
    parent1: parent('parent1'),
    transfer: pick(data, 'transfer', ['new', 'transfer']) === 'transfer',
    choices: {
      siblings: pick(data, siblings.id, choiceIds(siblings.options)),
      tanshinFunin: pick(data, tanshinFunin.id, choiceIds(tanshinFunin.options)),
      unlicensedCare: pick(data, unlicensedCare.id, choiceIds(unlicensedCare.options)),
      multiples: pick(data, multiples.id, choiceIds(multiples.options)),
    },
    toggles: {
      communityGrad: data.has('communityGrad'),
      cohabitingRelative: data.has('cohabitingRelative'),
      nearbyGrandparent: data.has('nearbyGrandparent'),
      declinedOffer: data.has('declinedOffer'),
    },
  };
  return pick(data, 'household', HOUSEHOLD_TYPES) === 'two-parent'
    ? { ...common, household: 'two-parent', parent2: parent('parent2') }
    : { ...common, household: 'single-parent' };
}

function element(root: ParentNode, selector: string): HTMLElement {
  const found = root.querySelector<HTMLElement>(selector);
  if (!found) throw new Error(`点数シミュレーターに ${selector} がありません`);
  return found;
}

function render(form: HTMLFormElement): void {
  const data = new FormData(form);
  const input = readInput(data);
  const score = calculateScore(input);
  const singleParent = input.household === 'single-parent';

  element(form, '[data-score="total"]').textContent = formatPoints(score.total);
  element(form, '[data-score="base"]').textContent = formatPoints(score.baseTotal);
  element(form, '[data-score="base-detail"]').textContent = describeBase(input, score);
  element(form, '[data-score="adjustment"]').textContent = formatSignedPoints(score.adjustmentTotal);

  const applied = score.appliedAdjustments.map(({ label, points }) => {
    const item = document.createElement('li');
    item.className = points > 0 ? 'score-applied-bonus' : 'score-applied-penalty';
    item.textContent = `${label} ${formatSignedPoints(points)}`;
    return item;
  });
  if (applied.length === 0) {
    const none = document.createElement('li');
    none.className = 'score-applied-none';
    none.textContent = 'なし';
    applied.push(none);
  }
  element(form, '[data-score="applied"]').replaceChildren(...applied);

  element(form, '[data-score-parent2]').hidden = singleParent;
  element(form, '[data-score-single-note]').hidden = !singleParent;

  // 就労時間の各選択肢に、いまの世帯区分と区分で選んだときの基本点数を出す。保護者2はふたり親のときだけ表示する。
  for (const slot of ['parent1', 'parent2'] as const) {
    const household = slot === 'parent1' ? input.household : 'two-parent';
    const status = pick(data, `${slot}-status`, WORK_STATUSES);
    for (const { hours } of BASE_SCORE_TIERS) {
      const pill = element(form, `input[name="${slot}-hours"][value="${hours}"]`).parentElement!;
      element(pill, '.score-pill-points').textContent = formatPoints(parentBaseScore(household, { status, hours }));
    }
  }
}

export function initScoreCalculator(form: HTMLFormElement): void {
  form.addEventListener('change', () => render(form));
  element(form, '[data-score-reset]').addEventListener('click', () => {
    form.reset();
    render(form);
  });
  render(form);
}
