import { readFileSync } from 'node:fs';
import * as v from 'valibot';
import { describe, expect, it } from 'vitest';
import { DatasetSchema, type Dataset, type Facility, type Ward } from '../../src/schema.ts';
import { commonVacancyLabel, escapeHtml, jsonLdScript } from './site.ts';
import { renderSitemap, sitemapEntries } from './sitemap.ts';
import { renderTopPageHead, renderTopPageRoot, topPageMeta } from './top-page.ts';

const data = v.parse(DatasetSchema, JSON.parse(readFileSync('src/data/facilities.json', 'utf8')));

function withWards(wards: Ward[], facilities: Facility[]): Dataset {
  return { ...data, wards, facilities };
}

describe('escapeHtml', () => {
  it('HTML の特殊文字を実体参照にする', () => {
    expect(escapeHtml(`<a href="x">'&'</a>`)).toBe('&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;');
  });
});

describe('jsonLdScript', () => {
  it('値に含まれる </script> で要素が閉じない', () => {
    const html = jsonLdScript({ name: '</script><script>alert(1)</script>' });
    expect(html.match(/<\/script>/g)).toHaveLength(1);
    expect(JSON.parse(html.replace(/^<script[^>]*>|<\/script>$/g, ''))).toEqual({
      name: '</script><script>alert(1)</script>',
    });
  });
});

describe('commonVacancyLabel', () => {
  it('全区で同じ時点ならその表示を、異なれば null を返す', () => {
    const [a, b] = data.wards;
    expect(commonVacancyLabel([a, { ...b, vacancyFor: a.vacancyFor, vacancyAsOf: a.vacancyAsOf }])).toBe(
      `${a.vacancyFor}（${a.vacancyAsOf}）`,
    );
    expect(commonVacancyLabel([a, { ...b, vacancyAsOf: `${a.vacancyAsOf}改` }])).toBeNull();
  });
});

describe('トップページ', () => {
  it('タイトルと説明に検索語と施設数を入れる', () => {
    const { title, description } = topPageMeta(data);
    expect(title).toBe(
      `大阪市の保育園 空き状況マップ｜全24区・${data.facilities.length.toLocaleString('ja-JP')}施設の0〜5歳クラス別空き人数`,
    );
    expect(description).toContain('大阪市の保育園・認定こども園');
    expect(description.length).toBeLessThanOrEqual(160);
  });

  it('head に canonical と WebSite の構造化データを入れる', () => {
    const head = renderTopPageHead(data);
    expect(head).toContain('<link rel="canonical" href="https://osaka.hoiku-map.com/" />');
    expect(head).toContain('"@type":"WebSite"');
    expect(head.match(/<title>/g)).toHaveLength(1);
  });

  it('区ごとの施設数と空きのある施設数を出す', () => {
    const [ward] = data.wards;
    const facilities = data.facilities.filter((f) => f.ward === ward.id).slice(0, 2);
    const [open, full] = facilities;
    const root = renderTopPageRoot(
      withWards(
        [ward],
        [
          { ...open, vacancies: [1, 0, 0, 0, 0, 0], sharedVacancy: null },
          { ...full, vacancies: [0, 0, 0, 0, 0, null], sharedVacancy: null },
        ],
      ),
    );
    expect(root).toContain(`<li><a href="/${ward.id}/">${ward.name}</a> 2施設（空きあり 1施設）</li>`);
    expect(root).toContain('<p role="status">施設データを読み込んでいます…</p>');
  });

  it('区名や時点の文字列をエスケープする', () => {
    const [ward] = data.wards;
    const facility = data.facilities.find((f) => f.ward === ward.id)!;
    const root = renderTopPageRoot(withWards([{ ...ward, name: '<b>区', vacancyAsOf: 'a&b' }], [facility]));
    expect(root).toContain('&lt;b&gt;区');
    expect(root).toContain('a&amp;b');
    expect(root).not.toContain('<b>');
  });
});

describe('sitemap.xml', () => {
  it('トップページ・全区ページ・全施設ページを取得日つきで載せる', () => {
    const latest = data.wards
      .map((w) => w.snapshot)
      .sort()
      .at(-1);
    const snapshotByWard = new Map(data.wards.map((w) => [w.id, w.snapshot]));
    expect(sitemapEntries(data)).toEqual([
      { path: '/', lastmod: latest },
      ...data.wards.map((w) => ({ path: `/${w.id}/`, lastmod: w.snapshot })),
      ...data.facilities.map((f) => ({
        path: `/facility/${encodeURIComponent(f.id)}/`,
        lastmod: snapshotByWard.get(f.ward),
      })),
    ]);
    expect(renderSitemap([{ path: '/', lastmod: '2026-11-22' }])).toBe(`<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url>
    <loc>https://osaka.hoiku-map.com/</loc>
    <lastmod>2026-11-22</lastmod>
  </url>
</urlset>
`);
  });
});
