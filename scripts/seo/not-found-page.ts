import type { Dataset } from '../../src/schema.ts';
import { GUIDE_PATH, wardPath } from './shared.ts';
import { SITE_NAME, escapeHtml } from './site.ts';

export function notFoundPageMeta() {
  return {
    title: `ページが見つかりません｜${SITE_NAME}`,
    description: 'お探しのページは見つかりませんでした。地図・区別の空き状況・申込みガイドから保育施設の空き状況を探せます。',
  };
}

/** 存在しない URL の内容なので、検索結果に出さず canonical も付けない */
export function renderNotFoundPageHead(): string {
  const { title, description } = notFoundPageMeta();
  return [
    `<title>${escapeHtml(title)}</title>`,
    `<meta name="description" content="${escapeHtml(description)}" />`,
    '<meta name="robots" content="noindex" />',
  ].join('\n    ');
}

/** 他の静的ページと同じく、サイト名の後半をアクセント色で表示する */
const [SITE_AREA, SITE_SUFFIX] = SITE_NAME.split(' ');

export function renderNotFoundPageBody(data: Dataset): string {
  return `<div class="ward-page">
      <header class="ward-topbar">
        <p class="ward-site"><a href="/">${SITE_AREA} <span>${SITE_SUFFIX}</span></a></p>
      </header>
      <main class="ward-main">
        <section class="ward-hero" aria-labelledby="not-found-heading">
          <p class="not-found-status">404 Not Found</p>
          <h1 id="not-found-heading">ページが見つかりません</h1>
          <p>お探しのページは移動または削除されたか、URL が間違っている可能性があります。</p>
          <div class="hero-cta">
            <a class="cta" href="/"><span aria-hidden="true">📍</span>地図で空きのある施設を探す</a>
            <a class="cta-secondary" href="${GUIDE_PATH}">申込み・保活ガイド</a>
          </div>
        </section>

        <nav aria-labelledby="not-found-wards-heading">
          <h2 id="not-found-wards-heading">区別の空き状況</h2>
          <ul class="wards">
            ${data.wards.map((w) => `<li><a href="${wardPath(w)}">${escapeHtml(w.name)}</a></li>`).join('\n            ')}
          </ul>
        </nav>
      </main>
    </div>`;
}
