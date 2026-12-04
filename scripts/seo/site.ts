import type { Dataset, Facility, Ward } from '../../src/schema.ts';
import { vacancyCount } from '../../src/lib/vacancy.ts';
import type { OgImageMeta } from './og-image.ts';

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

/** 全区で同じなら「1月1日入所用」、区ごとに違えば null */
export function commonVacancyFor(wards: readonly Ward[]): string | null {
  const values = new Set(wards.map((w) => w.vacancyFor));
  return values.size === 1 ? [...values][0] || null : null;
}

export function areaLabel(data: Dataset): string {
  return data.wards.length >= 24 ? '全24区' : `${data.wards.length}区`;
}

/** SNS で共有したときのカード（OGP と X のカード） */
export function renderSocialMeta({
  title,
  description,
  url,
  ogImage,
}: {
  title: string;
  description: string;
  url: string;
  ogImage: OgImageMeta;
}): string[] {
  return [
    '<meta property="og:type" content="website" />',
    `<meta property="og:site_name" content="${escapeHtml(SITE_NAME)}" />`,
    `<meta property="og:title" content="${escapeHtml(title)}" />`,
    `<meta property="og:description" content="${escapeHtml(description)}" />`,
    `<meta property="og:url" content="${escapeHtml(url)}" />`,
    '<meta property="og:locale" content="ja_JP" />',
    `<meta property="og:image" content="${escapeHtml(ogImage.url)}" />`,
    `<meta property="og:image:width" content="${ogImage.width}" />`,
    `<meta property="og:image:height" content="${ogImage.height}" />`,
    `<meta property="og:image:alt" content="${escapeHtml(ogImage.alt)}" />`,
    '<meta name="twitter:card" content="summary_large_image" />',
  ];
}
