import type { Dataset, Facility, Ward } from '../../src/schema.ts';
import { vacancyCount } from '../../src/lib/vacancy.ts';

export const SITE_ORIGIN = 'https://osaka.hoiku-map.com';
/** 検索結果とブラウザのタブに出すサイト名。検索の入口なので GLOSSARY の例外として「保育園」と書く */
export const SITE_NAME = '大阪市の保育園 空き状況マップ';

const HTML_ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

export function escapeHtml(value: string | number): string {
  return String(value).replace(/[&<>"']/g, (c) => HTML_ESCAPES[c]);
}

/** `<script type="application/ld+json">` の中で `</script>` などとして解釈されないよう `<` を逃がす */
export function jsonLdScript(value: unknown): string {
  return `<script type="application/ld+json">${JSON.stringify(value).replace(/</g, '\\u003c')}</script>`;
}

export const formatCount = (n: number) => n.toLocaleString('ja-JP');

/** 空き人数が1人以上ある施設（企業主導型は地域枠） */
export const hasVacancy = (f: Facility) => vacancyCount(f, []) > 0;

/** 全区で同じなら「12月1日入所用（令和8年11月1日現在）」、区ごとに違えば null */
export function commonVacancyLabel(wards: readonly Ward[]): string | null {
  const labels = new Set(wards.map((w) => `${w.vacancyFor}（${w.vacancyAsOf}）`));
  return labels.size === 1 ? [...labels][0] : null;
}

export function areaLabel(data: Dataset): string {
  return data.wards.length >= 24 ? '全24区' : `${data.wards.length}区`;
}
