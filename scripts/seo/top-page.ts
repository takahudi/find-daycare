import type { Dataset } from '../../src/schema.ts';
import {
  SITE_NAME,
  SITE_ORIGIN,
  areaLabel,
  commonVacancyLabel,
  escapeHtml,
  formatCount,
  hasVacancy,
  jsonLdScript,
} from './site.ts';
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
export function renderTopPageHead(data: Dataset): string {
  const { title, description } = topPageMeta(data);
  const url = `${SITE_ORIGIN}/`;
  return [
    `<title>${escapeHtml(title)}</title>`,
    `<meta name="description" content="${escapeHtml(description)}" />`,
    `<link rel="canonical" href="${url}" />`,
    '<meta property="og:type" content="website" />',
    `<meta property="og:site_name" content="${escapeHtml(SITE_NAME)}" />`,
    `<meta property="og:title" content="${escapeHtml(title)}" />`,
    `<meta property="og:description" content="${escapeHtml(description)}" />`,
    `<meta property="og:url" content="${url}" />`,
    '<meta property="og:locale" content="ja_JP" />',
    '<meta name="twitter:card" content="summary" />',
    jsonLdScript({ '@context': 'https://schema.org', '@type': 'WebSite', name: SITE_NAME, url, inLanguage: 'ja' }),
  ].join('\n    ');
}

/**
 * JavaScript 実行前に #root に出す内容。アプリの描画で置き換わるが、
 * 検索エンジンと読み込み中の利用者にサイトの概要と区ごとの件数を示す。
 */
export function renderTopPageRoot(data: Dataset): string {
  const vacancyLabel = commonVacancyLabel(data.wards);
  const wards = data.wards.map((w) => {
    const facilities = data.facilities.filter((f) => f.ward === w.id);
    const open = facilities.filter(hasVacancy).length;
    return `<li><a href="${wardPath(w)}">${escapeHtml(w.name)}</a> ${formatCount(facilities.length)}施設（空きあり ${formatCount(open)}施設）</li>`;
  });
  return `<div class="loading-app">
        <header class="loading-topbar">
          <h1>大阪市の保育園 <span>空き状況マップ</span></h1>
        </header>
        <main class="loading-list">
          <p role="status">施設データを読み込んでいます…</p>
          <section class="loading-overview" aria-labelledby="loading-overview-heading">
            <p>
              大阪市${escapeHtml(areaLabel(data))}の保育施設（保育所・認定こども園・地域型保育事業・企業主導型保育事業所）${formatCount(data.facilities.length)}施設の、0〜5歳クラス別の空き人数を地図と一覧で確認できます。${vacancyLabel ? `空き人数は${escapeHtml(vacancyLabel)}の情報です。` : ''}
            </p>
            <h2 id="loading-overview-heading">区別の保育園 空き状況</h2>
            <ul>
              ${wards.join('\n              ')}
            </ul>
          </section>
        </main>
      </div>`;
}
