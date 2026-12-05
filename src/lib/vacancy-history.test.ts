import { describe, expect, it } from 'vitest';
import type { Facility, VacancyHistoryEntry } from '../schema';
import {
  formatMonthFull,
  formatMonthShort,
  formatVacancyChangeBadge,
  isNewlyOpen,
  vacancyChange,
  vacancyTrend,
  type VacancyChange,
} from './vacancy-history';

type Vacancies = (number | null)[];
const entry = (month: string, vacancies: Vacancies, sharedVacancy: Facility['sharedVacancy'] = null): VacancyHistoryEntry => ({
  month,
  vacancies,
  sharedVacancy,
});
const facility = (
  vacancies: Vacancies,
  vacancyHistory: VacancyHistoryEntry[],
  sharedVacancy: Facility['sharedVacancy'] = null,
) => ({ vacancies, sharedVacancy, vacancyHistory });

describe('前月比', () => {
  it('推移がなければ変化なしとして扱う', () => {
    expect(vacancyChange(facility([1, 0, 0, 0, 0, 0], []), [])).toEqual({ kind: 'none' });
  });

  it('前月0人から空きが出た施設を新規空きとする', () => {
    const f = facility([0, 2, 0, 0, 0, 0], [entry('2026-12', [0, 0, 0, 0, 0, 0])]);
    expect(vacancyChange(f, [])).toEqual({ kind: 'newly-open', current: 2, previous: 0, delta: 2, previousMonth: '2026-12' });
    expect(isNewlyOpen(f, [])).toBe(true);
  });

  it('直近の記録月と比べて増減を判定する', () => {
    const history = [entry('2026-11', [9, 9, 9, 9, 9, 9]), entry('2026-12', [1, 1, 0, 0, 0, 0])];
    expect(vacancyChange(facility([3, 1, 0, 0, 0, 0], history), [])).toMatchObject({
      kind: 'increased',
      delta: 2,
      previousMonth: '2026-12',
    });
    expect(vacancyChange(facility([0, 1, 0, 0, 0, 0], history), [])).toMatchObject({ kind: 'decreased', delta: -1 });
    expect(vacancyChange(facility([2, 0, 0, 0, 0, 0], history), [])).toMatchObject({ kind: 'unchanged', delta: 0 });
    expect(vacancyChange(facility([0, 0, 0, 0, 0, 0], [entry('2026-12', [0, 0, 0, 0, 0, 0])]), [])).toMatchObject({
      kind: 'unchanged',
    });
  });

  it('選んだ年齢クラスだけで比べる', () => {
    const f = facility([2, 0, 0, 0, 0, 0], [entry('2026-12', [0, 3, 0, 0, 0, 0])]);
    expect(vacancyChange(f, [0]).kind).toBe('newly-open');
    expect(vacancyChange(f, [1])).toMatchObject({ kind: 'decreased', delta: -3 });
    expect(vacancyChange(f, []).kind).toBe('decreased');
    expect(isNewlyOpen(f, [0])).toBe(true);
    expect(isNewlyOpen(f, [])).toBe(false);
  });

  it('年齢をまたぐ共有枠は前月・今月とも1回だけ数える', () => {
    const f = facility([0, 2, 2, 0, 0, 0], [entry('2026-12', [0, 1, 1, 0, 0, 0], { ages: [1, 2], count: 1 })], {
      ages: [1, 2],
      count: 2,
    });
    expect(vacancyChange(f, [])).toMatchObject({ kind: 'increased', current: 2, previous: 1, delta: 1 });
    expect(vacancyChange(f, [2])).toMatchObject({ kind: 'increased', current: 2, previous: 1 });
  });
});

describe('空き人数の推移', () => {
  it('記録月から今月まで古い順に並べる', () => {
    const f = facility([0, 3, 0, 0, 0, 0], [entry('2026-11', [1, 0, 0, 0, 0, 0]), entry('2026-12', [0, 0, 0, 0, 0, 0])]);
    expect(vacancyTrend(f, [], '2027-01')).toEqual([
      { month: '2026-11', count: 1 },
      { month: '2026-12', count: 0 },
      { month: '2027-01', count: 3 },
    ]);
    expect(vacancyTrend(f, [0], '2027-01').map((p) => p.count)).toEqual([1, 0, 0]);
  });

  it('記録がなければ空にする', () => {
    expect(vacancyTrend(facility([1, 0, 0, 0, 0, 0], []), [], '2027-01')).toEqual([]);
  });
});

describe('表示用の文言', () => {
  it('月を短い形と年つきの形で表す', () => {
    expect(formatMonthShort('2026-12')).toBe('12月');
    expect(formatMonthShort('2027-01')).toBe('1月');
    expect(formatMonthFull('2027-01')).toBe('2027年1月');
  });

  it.each<[VacancyChange, string | null]>([
    [{ kind: 'newly-open', current: 2, previous: 0, delta: 2, previousMonth: '2026-12' }, '新規空き +2'],
    [{ kind: 'increased', current: 3, previous: 1, delta: 2, previousMonth: '2026-12' }, '前月比 +2'],
    [{ kind: 'decreased', current: 1, previous: 3, delta: -2, previousMonth: '2026-12' }, '前月比 -2'],
    [{ kind: 'unchanged', current: 1, previous: 1, delta: 0, previousMonth: '2026-12' }, null],
    [{ kind: 'none' }, null],
  ])('%o を %s と表す', (change, label) => {
    expect(formatVacancyChangeBadge(change)).toBe(label);
  });
});
