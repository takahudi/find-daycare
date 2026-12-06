import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { Resvg } from '@resvg/resvg-js';
import type { Dataset } from '../../src/schema.ts';
import { SITE_NAME, SITE_ORIGIN, areaLabel, commonVacancyFor, escapeHtml, formatCount, hasVacancy } from './site.ts';

const OG_IMAGE_WIDTH = 1200;
const OG_IMAGE_HEIGHT = 630;

/** 両ウェイトの TTF に入っているファミリー名（Medium は name ID 16、Bold は name ID 1） */
const FONT_FAMILY = 'Noto Sans JP';
const require = createRequire(import.meta.url);
const FONT_FILES = [
  require.resolve('@expo-google-fonts/noto-sans-jp/500Medium/NotoSansJP_500Medium.ttf'),
  require.resolve('@expo-google-fonts/noto-sans-jp/700Bold/NotoSansJP_700Bold.ttf'),
];

interface OgMetric {
  readonly label: string;
  readonly value: string;
  readonly unit?: string;
  readonly tone: 'default' | 'open';
}

/** OGP 画像1枚分の内容。区ごとの画像も同じ描画で作れるよう、文言と数値だけを持つ */
export interface OgCardModel {
  readonly siteHost: string;
  /** 右上の入所月（例：1月1日入所用）。区ごとに違えば出さない */
  readonly badge: string | null;
  readonly headingLines: readonly [string, string];
  readonly subtitle: string;
  readonly metrics: readonly [OgMetric, OgMetric, OgMetric];
  readonly alt: string;
}

export interface OgImageMeta {
  /** ビルド結果の中のパス（assets/og-<hash>.png） */
  readonly fileName: string;
  readonly path: string;
  readonly url: string;
  readonly width: number;
  readonly height: number;
  readonly alt: string;
  readonly svg: string;
}

export function buildTopOgCard(data: Dataset): OgCardModel {
  const area = areaLabel(data);
  const count = formatCount(data.facilities.length);
  const open = formatCount(data.facilities.filter(hasVacancy).length);
  return {
    siteHost: new URL(SITE_ORIGIN).host,
    badge: commonVacancyFor(data.wards),
    headingLines: ['大阪市の保育園', '空き状況マップ'],
    subtitle: '0〜5歳クラス別の空き人数を地図と一覧で確認',
    metrics: [
      { label: '対象エリア', value: area, tone: 'default' },
      { label: '掲載施設', value: count, unit: '施設', tone: 'default' },
      { label: '空きあり', value: open, unit: '施設', tone: 'open' },
    ],
    alt: `${SITE_NAME}（${area}・${count}施設・空きあり${open}施設）`,
  };
}

/** Noto Sans JP の送り幅に合わせた目安（英数字は約0.59em、かな・漢字は1em） */
function textWidth(text: string, fontSize: number): number {
  const ascii = text.replace(/[^ -~]/g, '').length;
  return (ascii * 0.6 + text.length - ascii) * fontSize;
}

const BADGE_RIGHT = OG_IMAGE_WIDTH - 72;

function renderBadge(badge: string): string {
  // 左から余白20・点10・間隔10・文字・余白22。右端を揃え、文字の長さに合わせて左へ伸ばす
  const width = Math.ceil(62 + textWidth(badge, 18));
  const x = BADGE_RIGHT - width;
  return `<g transform="translate(${x} 36)">
    <rect width="${width}" height="44" rx="22" fill="#ffffff" stroke="#eae2dc" stroke-width="1.5"/>
    <circle cx="25" cy="22" r="5" fill="#257b56"/>
    <text x="40" y="29" font-size="18" font-weight="700" fill="#292220">${escapeHtml(badge)}</text>
  </g>`;
}

function renderMetric(metric: OgMetric, x: number): string {
  const unit = metric.unit
    ? `<tspan dx="6" font-size="24" font-weight="700" fill="#665a56">${escapeHtml(metric.unit)}</tspan>`
    : '';
  return `<g transform="translate(${x} 522)">
    <text font-size="17" font-weight="700" fill="#665a56">${escapeHtml(metric.label)}</text>
    <text y="56" font-size="44" font-weight="700" fill="${metric.tone === 'open' ? '#257b56' : '#292220'}">${escapeHtml(metric.value)}${unit}</text>
  </g>`;
}

export function renderOgSvg(card: OgCardModel): string {
  const [line1, line2] = card.headingLines;
  const metrics = card.metrics.map((m, i) => renderMetric(m, [72, 456, 850][i])).join('\n  ');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${OG_IMAGE_WIDTH}" height="${OG_IMAGE_HEIGHT}" viewBox="0 0 ${OG_IMAGE_WIDTH} ${OG_IMAGE_HEIGHT}" font-family="${FONT_FAMILY}">
  <defs>
    <pattern id="dots" width="26" height="26" patternUnits="userSpaceOnUse">
      <circle cx="13" cy="13" r="1.35" fill="#e2d9d3"/>
    </pattern>
    <linearGradient id="fade" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="#faf7f5" stop-opacity="1"/>
      <stop offset="0.56" stop-color="#faf7f5" stop-opacity="0.96"/>
      <stop offset="0.78" stop-color="#faf7f5" stop-opacity="0.18"/>
      <stop offset="1" stop-color="#faf7f5" stop-opacity="0"/>
    </linearGradient>
    <filter id="shadow" x="-50%" y="-50%" width="200%" height="200%">
      <feDropShadow dx="0" dy="6" stdDeviation="9" flood-color="#292220" flood-opacity="0.11"/>
    </filter>
    <clipPath id="hero">
      <rect x="16" y="116" width="1184" height="358"/>
    </clipPath>
  </defs>
  <rect width="${OG_IMAGE_WIDTH}" height="${OG_IMAGE_HEIGHT}" fill="#faf7f5"/>
  <g clip-path="url(#hero)">
    <rect x="640" y="116" width="560" height="358" fill="url(#dots)"/>
    <g fill="none" stroke="#eae2dc" stroke-linecap="round">
      <path d="M 660 426 C 760 400 840 330 950 318 S 1120 270 1200 196" stroke-width="14"/>
      <path d="M 740 116 L 960 474 M 1170 116 L 900 474 M 660 238 L 1200 304" stroke-width="5"/>
      <path d="M 820 116 C 860 220 1060 200 1120 474" stroke-width="3"/>
    </g>
    <rect x="640" y="116" width="560" height="358" fill="url(#fade)"/>
    <circle cx="1015" cy="296" r="56" fill="#257b56" fill-opacity="0.09"/>
    <circle cx="1015" cy="296" r="34" fill="#257b56" fill-opacity="0.16"/>
    <g stroke="#ffffff" stroke-width="4" filter="url(#shadow)">
      <circle cx="888" cy="212" r="11" fill="#336cbc"/>
      <circle cx="1126" cy="216" r="11" fill="#9c4678"/>
      <circle cx="912" cy="402" r="11" fill="#765cb3"/>
      <circle cx="1114" cy="392" r="11" fill="#97641a"/>
    </g>
    <g transform="translate(1015 296)" filter="url(#shadow)">
      <path d="M 0 0 C -8 -16 -30 -36 -30 -58 A 30 30 0 1 1 30 -58 C 30 -36 8 -16 0 0 Z" fill="#257b56" stroke="#ffffff" stroke-width="5" stroke-linejoin="round"/>
      <circle cy="-58" r="13" fill="#ffffff"/>
    </g>
  </g>
  <rect width="16" height="${OG_IMAGE_HEIGHT}" fill="#c84b31"/>
  <path d="M 16 116 H ${OG_IMAGE_WIDTH} M 16 474 H ${OG_IMAGE_WIDTH} M 412 474 V ${OG_IMAGE_HEIGHT} M 806 474 V ${OG_IMAGE_HEIGHT}" stroke="#eae2dc" stroke-width="1.5"/>
  <g transform="translate(72 36)">
    <circle cx="22" cy="22" r="21" fill="#c84b31"/>
    <path d="M 11.5 24 L 22 13.5 L 32.5 24 L 32.5 32.5 L 11.5 32.5 Z" fill="#ffffff"/>
    <circle cx="22" cy="26" r="3.4" fill="#2f9e6e"/>
    <text x="58" y="30" font-size="22" font-weight="700" fill="#292220">${escapeHtml(card.siteHost)}</text>
  </g>
  ${card.badge === null ? '' : renderBadge(card.badge)}
  <g transform="translate(72 254)" font-size="78" font-weight="700">
    <text fill="#292220">${escapeHtml(line1)}</text>
    <text y="98" fill="#c84b31">${escapeHtml(line2)}</text>
  </g>
  <text x="72" y="422" font-size="24" font-weight="500" fill="#5c504c">${escapeHtml(card.subtitle)}</text>
  ${metrics}
</svg>
`;
}

/** トップページの OGP 画像。ファイル名に SVG のハッシュを入れ、データが変われば SNS のキャッシュも切り替わる */
export function ogImageMeta(data: Dataset): OgImageMeta {
  const card = buildTopOgCard(data);
  const svg = renderOgSvg(card);
  const hash = createHash('sha256').update(svg).digest('hex').slice(0, 8);
  const fileName = `assets/og-${hash}.png`;
  const path = `/${fileName}`;
  return {
    fileName,
    path,
    url: `${SITE_ORIGIN}${path}`,
    width: OG_IMAGE_WIDTH,
    height: OG_IMAGE_HEIGHT,
    alt: card.alt,
    svg,
  };
}

export function renderOgPng(svg: string): Uint8Array {
  return new Resvg(svg, {
    font: { fontFiles: FONT_FILES, loadSystemFonts: false, defaultFontFamily: FONT_FAMILY },
  })
    .render()
    .asPng();
}
