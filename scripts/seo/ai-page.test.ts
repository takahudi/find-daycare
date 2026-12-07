import { readFileSync } from 'node:fs';
import * as v from 'valibot';
import { describe, expect, it } from 'vitest';
import { DatasetSchema } from '../../src/schema.ts';
import { TOOLS } from '../../worker/mcp/tools.ts';
import { AI_GUIDE_LASTMOD, AI_TOOLS, aiPageMeta, renderAiPageBody, renderAiPageHead } from './ai-page.ts';
import { ogImageMeta } from './og-image.ts';
import { escapeHtml } from './site.ts';

const data = v.parse(DatasetSchema, JSON.parse(readFileSync('src/data/facilities.json', 'utf8')));
const ogImage = ogImageMeta(data);
const head = renderAiPageHead(ogImage);
const body = renderAiPageBody(data);

function jsonLd(type: string) {
  const blocks = [...head.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/g)].map((m) => JSON.parse(m[1]));
  const block = blocks.find((b) => b['@type'] === type);
  expect(block, type).toBeDefined();
  return block;
}

function sectionHtml(id: string): string {
  const match = body.match(new RegExp(`<section[^>]* id="${id}"[\\s\\S]*?</section>`));
  expect(match, id).not.toBeNull();
  return match![0];
}

/** id の要素の中身を、ブラウザの textContent と同じくタグを除いて実体参照を戻した文字列で返す */
function textOf(id: string): string {
  const match = body.match(new RegExp(`<pre[^>]* id="${id}"[^>]*>([\\s\\S]*?)</pre>`));
  expect(match, id).not.toBeNull();
  return match![1]
    .replace(/<[^>]+>/g, '')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

describe('AI エージェント連携ガイド', () => {
  it('タイトル・説明・canonical・OGP を入れる', () => {
    const { title, description, url } = aiPageMeta();
    expect(title).toContain('Meta Muse');
    expect(description.length).toBeLessThanOrEqual(160);
    expect(url).toBe('https://osaka.hoiku-map.com/ai/');
    expect(head.match(/<title>/g)).toHaveLength(1);
    expect(head).toContain(`<title>${escapeHtml(title)}</title>`);
    expect(head).toContain(`<meta name="description" content="${escapeHtml(description)}" />`);
    expect(head).toContain('<link rel="canonical" href="https://osaka.hoiku-map.com/ai/" />');
    expect(head).toContain('<meta property="og:url" content="https://osaka.hoiku-map.com/ai/" />');
    expect(head).toContain(`<meta property="og:image" content="${ogImage.url}" />`);
    expect(head).toContain('<meta name="twitter:card" content="summary_large_image" />');
  });

  it('パンくずと記事の構造化データを出す', () => {
    expect(jsonLd('BreadcrumbList').itemListElement).toEqual([
      { '@type': 'ListItem', position: 1, name: '大阪市', item: 'https://osaka.hoiku-map.com/' },
      { '@type': 'ListItem', position: 2, name: 'AI エージェント連携ガイド', item: 'https://osaka.hoiku-map.com/ai/' },
    ]);
    const article = jsonLd('Article');
    expect(article.headline).toBe(aiPageMeta().title);
    expect(article.dateModified).toBe(AI_GUIDE_LASTMOD);
  });

  it('目次の各項目が本文のセクションを指す', () => {
    const toc = body.match(/<nav class="guide-toc"[\s\S]*?<\/nav>/)![0];
    const ids = [...toc.matchAll(/href="#([^"]+)"/g)].map((m) => m[1]);
    expect(ids).toEqual(['muse', 'other-agents', 'tools', 'notes']);
    for (const id of ids) sectionHtml(id);
  });

  it('Meta Muse に貼る接続の文章に MCP サーバーの URL を入れる', () => {
    const connect = textOf('prompt-muse-connect');
    expect(connect).toContain('URL: https://osaka.hoiku-map.com/mcp');
    expect(connect).toContain('Remote Streamable HTTP');
    expect(sectionHtml('muse')).toContain('id="prompt-muse-connect"');
    expect(textOf('mcp-endpoint')).toBe('https://osaka.hoiku-map.com/mcp');
  });

  it('開発者向けの設定例は JSON として読め、同じ URL を指す', () => {
    expect(JSON.parse(textOf('prompt-dev-config'))).toEqual({
      mcpServers: { 'osaka-hoiku-map': { type: 'http', url: 'https://osaka.hoiku-map.com/mcp' } },
    });
    expect(sectionHtml('other-agents')).toContain('href="/llms.txt"');
  });

  it('機能の一覧が MCP サーバーのツールと一致する', () => {
    expect(AI_TOOLS.map((t) => t.name)).toEqual(Object.keys(TOOLS));
    const tools = sectionHtml('tools');
    for (const name of Object.keys(TOOLS)) expect(tools.replaceAll('<wbr>', '')).toContain(`<code>${name}</code>`);
  });

  it('コピーボタンはページ内の文章を指し、スクリプトが有効になるまで隠す', () => {
    const buttons = [...body.matchAll(/<button[^>]*data-copy-target="([^"]+)"[^>]*>/g)];
    expect(buttons.length).toBeGreaterThanOrEqual(5);
    for (const [tag, target] of buttons) {
      expect(body).toContain(`<pre class="prompt-text" id="${target}"`);
      expect(tag).toContain(' hidden');
    }
    expect(body).toContain('data-copy-status');
  });
});
