import type { Facility } from '../schema.ts';
import { vacancyCount } from './vacancy.ts';

type WithHistory = Pick<Facility, 'vacancies' | 'sharedVacancy' | 'vacancyHistory'>;

/** 直近の記録月と比べた空き人数の変化。記録がなければ none */
export type VacancyChange =
  | { kind: 'none' }
  | { kind: 'newly-open'; current: number; previous: 0; delta: number; previousMonth: string }
  | { kind: 'increased'; current: number; previous: number; delta: number; previousMonth: string }
  | { kind: 'decreased'; current: number; previous: number; delta: number; previousMonth: string }
  | { kind: 'unchanged'; current: number; previous: number; delta: 0; previousMonth: string };

interface VacancyTrendPoint {
  month: string;
  count: number;
}

/** 選んだ年齢クラス（未選択なら全年齢）の空き人数を、直近の記録月と比べる */
export function vacancyChange(facility: WithHistory, ages: readonly number[]): VacancyChange {
  const last = facility.vacancyHistory.at(-1);
  if (!last) return { kind: 'none' };
  const current = vacancyCount(facility, ages);
  const previous = vacancyCount(last, ages);
  const delta = current - previous;
  const previousMonth = last.month;
  if (previous === 0 && current > 0) return { kind: 'newly-open', current, previous, delta, previousMonth };
  if (delta > 0) return { kind: 'increased', current, previous, delta, previousMonth };
  if (delta < 0) return { kind: 'decreased', current, previous, delta, previousMonth };
  return { kind: 'unchanged', current, previous, delta: 0, previousMonth };
}

/** 前月は空きがなく、今月は空きがある */
export const isNewlyOpen = (facility: WithHistory, ages: readonly number[]) =>
  vacancyChange(facility, ages).kind === 'newly-open';

/** 記録月から今月までの空き人数を古い月から並べる。記録がなければ空 */
export function vacancyTrend(facility: WithHistory, ages: readonly number[], currentMonth: string): VacancyTrendPoint[] {
  if (facility.vacancyHistory.length === 0) return [];
  return [
    ...facility.vacancyHistory.map((entry) => ({ month: entry.month, count: vacancyCount(entry, ages) })),
    { month: currentMonth, count: vacancyCount(facility, ages) },
  ];
}

/** '2026-12' → '12月' */
export const formatMonthShort = (month: string) => `${Number(month.slice(5, 7))}月`;

/** '2026-12' → '2026年12月' */
export const formatMonthFull = (month: string) => `${month.slice(0, 4)}年${formatMonthShort(month)}`;

export function formatVacancyChangeBadge(change: VacancyChange): string | null {
  if (change.kind === 'newly-open') return `新規空き +${change.delta}`;
  if (change.kind === 'increased') return `前月比 +${change.delta}`;
  if (change.kind === 'decreased') return `前月比 ${change.delta}`;
  return null;
}
