import type { Dataset } from '../../src/schema.ts';
import type { OgImageMeta } from './og-image.ts';
import { AI_GUIDE_PATH } from './shared.ts';
import { SITE_NAME, SITE_ORIGIN, escapeHtml, jsonLdScript, renderSocialMeta } from './site.ts';

export const AI_GUIDE_LASTMOD = '2026-12-07';

const BREADCRUMB_NAME = 'AI エージェント連携ガイド';
const MCP_URL = `${SITE_ORIGIN}/mcp`;

const SECTIONS = [
  { id: 'muse', title: 'Meta Muse での使い方' },
  { id: 'other-agents', title: 'ほかの AI エージェント・開発ツールでの接続' },
  { id: 'tools', title: 'AI が使える 5 つの機能' },
  { id: 'notes', title: '使うときの注意点' },
] as const;

type SectionId = (typeof SECTIONS)[number]['id'];

interface Prompt {
  id: string;
  title: string;
  text: string;
}

const CONNECT_PROMPT: Prompt = {
  id: 'prompt-muse-connect',
  title: 'Muse のチャットに貼り付ける文章',
  text: `新しいリモート MCP サーバーをカスタムコネクタとして接続してください。
- 名前: 大阪市 保育施設空き状況マップ
- 接続方式: Remote Streamable HTTP
- URL: ${MCP_URL}
- 認証: なし（読み取り専用）
接続できたら、使えるツール一覧を教えてください。`,
};

const QUESTION_PROMPTS: readonly Prompt[] = [
  {
    id: 'prompt-station',
    title: '駅からの徒歩時間と開所時間で探す',
    text: '本町駅から徒歩15分以内で、0〜2歳クラスに空きがあって19:00以降まで預けられる保育施設を徒歩時間の短い順に探してください。地図で比較できるURLとGoogleマップの徒歩ルートも添えてください。',
  },
  {
    id: 'prompt-address',
    title: '自宅住所から探して表で比べる',
    text: '大阪市西区北堀江1丁目から徒歩12分以内で、0歳または1歳クラスに空きがある保育施設を5件まで挙げて、開所時間・空き人数の推移・特徴を表で比べてください。',
  },
  {
    id: 'prompt-score',
    title: '利用調整の点数と申込みの流れを確認する',
    text: '夫婦ともに月160時間以上の就労で、上の子が同じ施設を利用中（1人）の場合、大阪市の利用調整点数は何点になりますか？あわせて4月入所の申込みの流れも教えてください。',
  },
];

const DEV_CONFIG: Prompt = {
  id: 'prompt-dev-config',
  title: 'MCP 設定 JSON の例（Cursor の mcp.json など）',
  text: JSON.stringify({ mcpServers: { 'osaka-hoiku-map': { type: 'http', url: MCP_URL } } }, null, 2),
};

const DEV_CLAUDE_CODE: Prompt = {
  id: 'prompt-dev-claude-code',
  title: 'Claude Code で追加するコマンド',
  text: `claude mcp add --transport http osaka-hoiku-map ${MCP_URL}`,
};

/** worker/mcp/tools.ts の TOOLS と同じ名前・順序（ai-page.test.ts で照合する） */
export const AI_TOOLS: readonly { name: string; summary: string }[] = [
  { name: 'list_wards', summary: '大阪市24区の一覧と、区ごとの施設数・空きのある施設数・空き情報の時点を調べます。' },
  {
    name: 'search_facilities',
    summary:
      '区・クラス年齢・空き・開所時間・サービスで保育施設を絞り込みます。駅名や住所を伝えると、道路に沿った実際の徒歩時間の短い順に並べ、地図 URL と Google マップの徒歩ルートを添えます。',
  },
  {
    name: 'get_facility',
    summary: '1つの施設の住所・連絡先・年齢別の空き人数とその推移・定員・開所時間・サービスを調べます。',
  },
  {
    name: 'calculate_osaka_score',
    summary: '大阪市の保育利用調整基準（就労・就労内定の基本点数と主な調整指数）で、世帯の点数の目安を試算します。',
  },
  {
    name: 'get_application_guide',
    summary: '申込みの流れ・年間スケジュール・施設種別・点数・保育料・よくある質問の要点と、大阪市の公式資料の URL を返します。',
  },
];

const CAPABILITIES = [
  '最寄り駅や自宅住所からの実際の徒歩時間・道のり（道路に沿ったルート）で絞り込み・並べ替え',
  '条件を対話で伝えながら候補を絞り込み、結果の地図 URL・Google マップの徒歩ルートでそのまま確認',
  '利用調整の点数の試算や、申込みスケジュールの確認もチャットの中で完結',
] as const;

const NOTES = [
  '空き人数は各区が公表した時点の予定人数です。申込みの前に必ず区の保健福祉センター・各施設へご確認ください。',
  '徒歩時間は道路網に沿った徒歩ルートから求めています（経路を取得できない施設は直線距離から分速 80m で見積もります）。ベビーカーや子ども連れの場合は余裕を見てご確認ください。',
  'AI の回答には誤りや見落としが混ざることがあります。返ってきた施設ページ・地図 URL・大阪市の公式資料で最終確認してください。',
] as const;

export function aiPageMeta() {
  return {
    title: 'AI エージェント連携ガイド｜Meta Muse・Claude・ChatGPT から大阪市の保育施設を探す',
    description:
      'Meta Muse や Claude・ChatGPT などの AI エージェントに大阪市の保育施設の空き状況を調べてもらうための接続手順と、そのまま試せる質問例をまとめています。駅や自宅からの実際の徒歩時間で探せます。',
    url: SITE_ORIGIN + AI_GUIDE_PATH,
  };
}

export function renderAiPageHead(ogImage: OgImageMeta): string {
  const { title, description, url } = aiPageMeta();
  const breadcrumb = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: '大阪市', item: `${SITE_ORIGIN}/` },
      { '@type': 'ListItem', position: 2, name: BREADCRUMB_NAME, item: url },
    ],
  };
  const publisher = { '@type': 'Organization', name: SITE_NAME, url: `${SITE_ORIGIN}/` };
  const article = {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: title,
    description,
    inLanguage: 'ja',
    url,
    mainEntityOfPage: url,
    image: ogImage.url,
    dateModified: AI_GUIDE_LASTMOD,
    author: publisher,
    publisher,
  };
  return [
    `<title>${escapeHtml(title)}</title>`,
    `<meta name="description" content="${escapeHtml(description)}" />`,
    `<link rel="canonical" href="${escapeHtml(url)}" />`,
    ...renderSocialMeta({ title, description, url, ogImage }),
    jsonLdScript(breadcrumb),
    jsonLdScript(article),
  ].join('\n    ');
}

/** コピーボタンは main.ts がクリップボードを使えると確かめてから表示する */
function promptCard({ id, title, text }: Prompt, headingTag: 'h2' | 'h4' = 'h4'): string {
  return `<div class="prompt-card">
            <div class="prompt-card-head">
              <${headingTag} class="prompt-card-title" id="${id}-heading">${escapeHtml(title)}</${headingTag}>
              <button type="button" class="copy-button" data-copy-target="${id}" aria-describedby="${id}-heading" hidden>コピー</button>
            </div>
            <pre class="prompt-text" id="${id}" tabindex="0" aria-labelledby="${id}-heading">${escapeHtml(text)}</pre>
          </div>`;
}

function renderSection(id: SectionId, body: string): string {
  const { title } = SECTIONS.find((s) => s.id === id)!;
  return `<section class="guide-section" id="${id}" aria-labelledby="${id}-heading">
          <h2 id="${id}-heading">${escapeHtml(title)}</h2>
          ${body}
        </section>`;
}

function renderMuse(): string {
  return `<p>Meta Muse にこのサイトの MCP サーバーをつなぐと、チャットで条件を伝えるだけで保育施設を探せます。</p>
          <ol class="guide-steps">
            <li class="guide-step">
              <h3><span class="guide-step-num" aria-hidden="true">1</span>Muse に接続をお願いする（チャットに貼るだけ）</h3>
              ${promptCard(CONNECT_PROMPT)}
              <p class="ai-alt">設定画面から登録する場合は、<code>Settings</code> → <code>Connectors</code> → <code>Add custom connector</code> で <code>${MCP_URL}</code> を入力します（認証なし）。</p>
            </li>
            <li class="guide-step">
              <h3><span class="guide-step-num" aria-hidden="true">2</span>そのまま条件を伝えて探す（コピーして試せる質問例）</h3>
              <p>駅名・住所・クラス年齢・時間は、ご自身の条件に書き換えて使えます。</p>
              ${QUESTION_PROMPTS.map((p) => promptCard(p)).join('\n              ')}
            </li>
          </ol>`;
}

function renderOtherAgents(): string {
  return `<h3>Claude・ChatGPT などのカスタムコネクタに対応したアプリ</h3>
          <p>コネクタの追加画面で、Remote MCP（Streamable HTTP）の URL に <code>${MCP_URL}</code> を登録します。認証の設定は不要です。</p>
          <h3>開発者向けツール（Cursor・Claude Code・Codex など）</h3>
          <p>各ツールの MCP 設定に同じ URL を登録します。</p>
          ${promptCard(DEV_CONFIG)}
          ${promptCard(DEV_CLAUDE_CODE)}
          <p>サイトの概要とツールの一覧は <a href="/llms.txt">/llms.txt</a> にもまとめています。</p>`;
}

function renderTools(): string {
  return `<div class="guide-table-wrap">
            <table class="guide-table">
              <caption>AI が呼び出す機能（MCP ツール）</caption>
              <thead><tr><th scope="col">機能名</th><th scope="col">できること</th></tr></thead>
              <tbody>
                ${AI_TOOLS.map((t) => `<tr><th scope="row"><code>${t.name.replaceAll('_', '_<wbr>')}</code></th><td>${escapeHtml(t.summary)}</td></tr>`).join('\n                ')}
              </tbody>
            </table>
          </div>`;
}

const list = (items: readonly string[]) =>
  `<ul class="guide-list">${items.map((item) => `<li>${escapeHtml(item)}</li>`).join('')}</ul>`;

export function renderAiPageBody(data: Dataset): string {
  const [siteLead, siteTail] = SITE_NAME.split(' ');
  const toc = SECTIONS.map((s) => `<li><a href="#${s.id}">${escapeHtml(s.title)}</a></li>`);
  return `<div class="ward-page">
      <header class="ward-topbar">
        <p class="ward-site"><a href="/">${escapeHtml(siteLead)} <span>${escapeHtml(siteTail)}</span></a></p>
        <nav aria-label="パンくずリスト">
          <ol class="breadcrumb">
            <li><a href="/">大阪市</a></li>
            <li><a href="${AI_GUIDE_PATH}" aria-current="page">${BREADCRUMB_NAME}</a></li>
          </ol>
        </nav>
      </header>
      <main class="ward-main guide-main">
        <section class="ward-hero" aria-labelledby="ai-heading">
          <h1 id="ai-heading">AI エージェントで大阪市の保育施設を探す</h1>
          <p class="guide-lead">Meta Muse などの AI エージェントにこのサイトを接続すると、大阪市の保育施設${data.facilities.length.toLocaleString('ja-JP')}件の空き状況を、チャットで条件を伝えながら調べられます。地図で見るのに比べて、次のことができます。</p>
          ${list(CAPABILITIES)}
          <p class="guide-note">認証不要・読み取り専用です。AI が区役所へ申し込んだり、入力した内容がこのサイトに保存されたりすることはありません。</p>
          ${promptCard({ id: 'mcp-endpoint', title: 'MCP サーバーの URL', text: MCP_URL }, 'h2')}
          <div class="hero-cta">
            <a class="cta" href="/"><span aria-hidden="true">📍</span>地図で見る</a>
          </div>
          <nav class="guide-toc" aria-labelledby="ai-toc-heading">
            <h2 id="ai-toc-heading">目次</h2>
            <ol>
              ${toc.join('\n              ')}
            </ol>
          </nav>
        </section>

        ${renderSection('muse', renderMuse())}
        ${renderSection('other-agents', renderOtherAgents())}
        ${renderSection('tools', renderTools())}
        ${renderSection('notes', list(NOTES))}

        <p class="visually-hidden" role="status" data-copy-status></p>
      </main>
    </div>`;
}
