import { readFileSync } from 'node:fs';
import * as v from 'valibot';
import { describe, expect, it } from 'vitest';
import { DatasetSchema } from '../../src/schema.ts';
import { notFoundPageMeta, renderNotFoundPageBody, renderNotFoundPageHead } from './not-found-page.ts';
import { escapeHtml } from './site.ts';

const data = v.parse(DatasetSchema, JSON.parse(readFileSync('src/data/facilities.json', 'utf8')));
const head = renderNotFoundPageHead();
const body = renderNotFoundPageBody(data);
const hrefs = (html: string) => [...html.matchAll(/href="([^"]+)"/g)].map((m) => m[1]);

describe('404 ページ', () => {
  it('検索結果に出さず、canonical・OGP・構造化データを入れない', () => {
    const { title, description } = notFoundPageMeta();
    expect(head).toContain(`<title>${escapeHtml(title)}</title>`);
    expect(head).toContain(`<meta name="description" content="${escapeHtml(description)}" />`);
    expect(head).toContain('<meta name="robots" content="noindex" />');
    expect(head).not.toContain('canonical');
    expect(head).not.toContain('og:url');
    expect(head).not.toContain('application/ld+json');
  });

  it('見出しとトップ・申込みガイド・全区への導線を出す', () => {
    expect(body).toContain('<h1 id="not-found-heading">ページが見つかりません</h1>');
    expect(body).toContain('404');
    const links = hrefs(body);
    expect(links).toContain('/');
    expect(links).toContain('/guide/');
    expect(links.filter((href) => /^\/[a-z-]+\/$/.test(href) && href !== '/guide/')).toEqual(data.wards.map((w) => `/${w.id}/`));
    expect(data.wards).toHaveLength(24);
  });
});
