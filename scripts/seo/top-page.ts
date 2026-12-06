import type { Dataset } from '../../src/schema.ts';
import { ogImageMeta, type OgImageMeta } from './og-image.ts';
import {
  SITE_NAME,
  SITE_ORIGIN,
  areaLabel,
  commonVacancyLabel,
  escapeHtml,
  formatCount,
  hasVacancy,
  jsonLdScript,
  renderSocialMeta,
} from './site.ts';
import { GUIDE_PATH } from './shared.ts';
import { wardPath } from './ward-page.ts';

export function topPageMeta(data: Dataset) {
  const count = formatCount(data.facilities.length);
  const vacancyLabel = commonVacancyLabel(data.wards);
  const title = `${SITE_NAME}｜${areaLabel(data)}・${count}施設の0〜5歳クラス別空き人数`;
  const description =
    `大阪市の保育園・認定こども園・地域型保育・企業主導型保育の${count}施設の空き状況を、区別・0〜5歳クラス別に地図と一覧で確認できます。` +
    (vacancyLabel ? `${vacancyLabel}の情報。` : '') +
    '自宅から近い順の並び替えにも対応。';
  return { title, description };
}

/** index.html の head に差し込むタイトル・説明・OGP・構造化データ */
export function renderTopPageHead(data: Dataset, ogImage: OgImageMeta = ogImageMeta(data)): string {
  const { title, description } = topPageMeta(data);
  const url = `${SITE_ORIGIN}/`;
  return [
    `<title>${escapeHtml(title)}</title>`,
    `<meta name="description" content="${escapeHtml(description)}" />`,
    `<link rel="canonical" href="${url}" />`,
    ...renderSocialMeta({ title, description, url, ogImage }),
    jsonLdScript({ '@context': 'https://schema.org', '@type': 'WebSite', name: SITE_NAME, url, inLanguage: 'ja' }),
  ].join('\n    ');
}

/** JavaScript 実行前に表示し、アプリの描画で置き換える読み込み表示。 */
export function renderTopPageRoot(): string {
  const card = `<div class="loading-card">
              <div class="loading-badges"><span></span><span></span></div>
              <div class="loading-title"></div>
              <div class="loading-subtitle"></div>
              <div class="loading-vacancies">${'<span></span>'.repeat(6)}</div>
              <div class="loading-hours"></div>
              <div class="loading-footer"><span></span><span></span></div>
            </div>`;
  return `<div class="loading-app">
        <header class="loading-topbar">
          <h1>大阪市の保育園 <span>空き状況マップ</span></h1>
        </header>
        <main class="loading-list">
          <p class="visually-hidden" role="status">施設データを読み込んでいます…</p>
          <div class="loading-cards" aria-hidden="true">
            ${Array.from({ length: 4 }, () => card).join('\n            ')}
          </div>
        </main>
      </div>`;
}

/** JavaScript が無効な場合の案内と、区ごとの施設数を含む概要。 */
export function renderTopPageNoscript(data: Dataset): string {
  const vacancyLabel = commonVacancyLabel(data.wards);
  const wards = data.wards.map((w) => {
    const facilities = data.facilities.filter((f) => f.ward === w.id);
    const open = facilities.filter(hasVacancy).length;
    return `<li><a href="${wardPath(w)}">${escapeHtml(w.name)}</a> ${formatCount(facilities.length)}施設（空きあり ${formatCount(open)}施設）</li>`;
  });
  return `<p>施設の空き状況を表示するには JavaScript を有効にしてください。</p>
          <section class="loading-overview" aria-labelledby="loading-overview-heading">
            <p>
              大阪市${escapeHtml(areaLabel(data))}の保育施設（保育所・認定こども園・地域型保育事業・企業主導型保育事業所）${formatCount(data.facilities.length)}施設の、0〜5歳クラス別の空き人数を地図と一覧で確認できます。${vacancyLabel ? `空き人数は${escapeHtml(vacancyLabel)}の情報です。` : ''}
            </p>
            <h2 id="loading-overview-heading">区別の保育園 空き状況</h2>
            <ul>
              ${wards.join('\n              ')}
            </ul>
            <p class="loading-guide"><a href="${GUIDE_PATH}">申込みの流れ・日程・利用調整の点数（申込みガイド）</a></p>
          </section>`;
}
