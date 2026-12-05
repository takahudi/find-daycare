import { readFileSync } from 'node:fs';
import * as v from 'valibot';
import { describe, expect, it } from 'vitest';
import { DatasetSchema } from '../../src/schema.ts';
import { GUIDE_FAQS, GUIDE_LASTMOD, GUIDE_SECTIONS, OFFICIAL_LINKS } from './guide-content.ts';
import { guidePageMeta, renderGuidePageBody, renderGuidePageHead } from './guide-page.ts';
import { ogImageMeta } from './og-image.ts';
import { escapeHtml } from './site.ts';

const data = v.parse(DatasetSchema, JSON.parse(readFileSync('src/data/facilities.json', 'utf8')));
const ogImage = ogImageMeta(data);
const head = renderGuidePageHead(ogImage);
const body = renderGuidePageBody(data);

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

const hrefs = (html: string) => [...html.matchAll(/href="([^"]+)"/g)].map((m) => m[1].replace(/&amp;/g, '&'));

describe('申込みガイド', () => {
  it('タイトル・説明・canonical・OGP を入れる', () => {
    const { title, description, url } = guidePageMeta();
    expect(title).toContain('大阪市の保育園');
    expect(description.length).toBeLessThanOrEqual(160);
    expect(url).toBe('https://osaka.hoiku-map.com/guide/');
    expect(head.match(/<title>/g)).toHaveLength(1);
    expect(head).toContain(`<title>${escapeHtml(title)}</title>`);
    expect(head).toContain(`<meta name="description" content="${escapeHtml(description)}" />`);
    expect(head).toContain('<link rel="canonical" href="https://osaka.hoiku-map.com/guide/" />');
    expect(head).toContain('<meta property="og:url" content="https://osaka.hoiku-map.com/guide/" />');
    expect(head).toContain(`<meta property="og:image" content="${ogImage.url}" />`);
    expect(head).toContain('<meta name="twitter:card" content="summary_large_image" />');
  });

  it('パンくず・記事・FAQ の構造化データを出す', () => {
    expect(jsonLd('BreadcrumbList').itemListElement).toEqual([
      { '@type': 'ListItem', position: 1, name: '大阪市', item: 'https://osaka.hoiku-map.com/' },
      { '@type': 'ListItem', position: 2, name: '申込み・保活ガイド', item: 'https://osaka.hoiku-map.com/guide/' },
    ]);
    const article = jsonLd('Article');
    expect(article.headline).toBe(guidePageMeta().title);
    expect(article.dateModified).toBe(GUIDE_LASTMOD);
    expect(article.citation.map((c: { url: string }) => c.url)).toEqual(Object.values(OFFICIAL_LINKS).map((l) => l.url));
  });

  it('FAQ の構造化データと本文の質問・回答が一致する', () => {
    const faq = jsonLd('FAQPage');
    expect(faq.mainEntity).toEqual(
      GUIDE_FAQS.map((f) => ({ '@type': 'Question', name: f.question, acceptedAnswer: { '@type': 'Answer', text: f.answer } })),
    );
    const faqHtml = sectionHtml('faq');
    for (const f of GUIDE_FAQS) {
      expect(faqHtml).toContain(`<h3>${escapeHtml(f.question)}</h3>`);
      expect(faqHtml).toContain(`<p>${escapeHtml(f.answer)}</p>`);
    }
  });

  it('公式資料は大阪市と大阪市行政オンラインシステムの https の URL だけで、すべて本文からリンクする', () => {
    const linked = new Set(hrefs(body));
    for (const { url } of Object.values(OFFICIAL_LINKS)) {
      const { protocol, hostname } = new URL(url);
      expect(protocol).toBe('https:');
      expect(['www.city.osaka.lg.jp', 'lgpos.task-asp.net']).toContain(hostname);
      expect(linked.has(url), url).toBe(true);
    }
    const official = new Set<string>(Object.values(OFFICIAL_LINKS).map((l) => l.url));
    expect(hrefs(body).filter((h) => h.startsWith('http') && !official.has(h))).toEqual([]);
  });

  it('目次の全節に公式資料へのリンクがある', () => {
    expect(GUIDE_SECTIONS.map((s) => s.id)).toEqual(['flow', 'schedule', 'types', 'scoring', 'fee', 'faq', 'sources']);
    for (const { id } of GUIDE_SECTIONS) {
      expect(body).toContain(`<a href="#${id}">`);
      const external = hrefs(sectionHtml(id)).filter((h) => h.startsWith('https://'));
      expect(external.length, id).toBeGreaterThan(0);
    }
    expect(hrefs(sectionHtml('sources')).filter((h) => h.startsWith('https://'))).toHaveLength(
      Object.keys(OFFICIAL_LINKS).length,
    );
  });

  it('全区のページと地図アプリへリンクする', () => {
    expect(data.wards).toHaveLength(24);
    for (const ward of data.wards) expect(body).toContain(`<a href="/${ward.id}/">${ward.name}</a>`);
    expect(body).toContain('<a class="cta" href="/">');
  });

  it('本文では「保育園」を h1 とサイト名にしか使わない（GLOSSARY）', () => {
    const rest = body
      .replace(/<h1[^>]*>.*?<\/h1>/, '')
      .replace('<p class="ward-site"><a href="/">大阪市の保育園 <span>空き状況マップ</span></a></p>', '');
    expect(body.match(/保育園/g)!.length).toBeGreaterThan(rest.match(/保育園/g)?.length ?? 0);
    expect(rest).not.toContain('保育園');
  });

  it('文字列をエスケープし、ひな形の目印を残さない', () => {
    const [ward] = data.wards;
    const html = renderGuidePageBody({ ...data, wards: [{ ...ward, name: '<b>区' }] });
    expect(html).toContain('&lt;b&gt;区');
    expect(html).not.toContain('<b>');
    expect(head + body).not.toContain('<!-- seo:');
  });
});
