import { readFileSync } from 'node:fs';
import * as v from 'valibot';
import { describe, expect, it } from 'vitest';
import { DatasetSchema, type Dataset, type Facility } from '../../src/schema.ts';
import {
  admissionLabel,
  barClass,
  openCountsByAge,
  renderWardPageBody,
  renderWardPageHead,
  sortByVacancy,
  wardPageMeta,
} from './ward-page.ts';
import { renderTopPageHead } from './top-page.ts';

const data = v.parse(DatasetSchema, JSON.parse(readFileSync('src/data/facilities.json', 'utf8')));
const ward = data.wards.find((w) => w.id === 'kita')!;
const base = data.facilities.find((f) => f.ward === ward.id && f.facilityType === 'nursery')!;

function facility(overrides: Partial<Facility>): Facility {
  return { ...base, sharedVacancy: null, ...overrides };
}

function single(facilities: Facility[]): Dataset {
  return { ...data, wards: [ward, data.wards.find((w) => w.id !== ward.id)!], facilities };
}

describe('区ページ', () => {
  it('入所月を西暦で表す', () => {
    expect(admissionLabel({ admissionDate: '2027-01-01' })).toBe('2027年1月入所');
  });

  it('タイトル・説明・canonical に区名・入所月・施設数を入れる', () => {
    const meta = wardPageMeta(data, ward);
    const count = data.facilities.filter((f) => f.ward === 'kita').length;
    expect(meta.title).toBe(`大阪市北区の保育園 空き状況（${admissionLabel(ward)}）｜${count}施設`);
    expect(meta.description).toContain(`${ward.vacancyAsOf}・${ward.vacancyFor}`);
    expect(meta.description.length).toBeLessThanOrEqual(160);
    expect(renderWardPageHead(data, ward)).toContain('<link rel="canonical" href="https://osaka.hoiku-map.com/kita/" />');
  });

  it('SNS のカードにトップページと同じ OGP 画像を大きく出す', () => {
    const head = renderWardPageHead(data, ward);
    const image = head.match(
      /<meta property="og:image" content="(https:\/\/osaka\.hoiku-map\.com\/assets\/og-[0-9a-f]{8}\.png)" \/>/,
    );
    expect(image).not.toBeNull();
    expect(renderTopPageHead(data)).toContain(image![0]);
    expect(head).toContain('<meta property="og:url" content="https://osaka.hoiku-map.com/kita/" />');
    expect(head).toContain('<meta property="og:image:width" content="1200" />');
    expect(head).toContain('<meta property="og:image:height" content="630" />');
    expect(head).toContain('<meta property="og:image:alt" content="大阪市の保育園 空き状況マップ（全24区・');
    expect(head).toContain('<meta name="twitter:card" content="summary_large_image" />');
  });

  it('空き人数の多い順、同数はふりがな順に並べる', () => {
    const a = facility({ id: 'a', kana: 'い', vacancies: [0, 0, 0, 0, 0, 0] });
    const b = facility({ id: 'b', kana: 'あ', vacancies: [0, 0, 0, 0, 0, 0] });
    const c = facility({ id: 'c', kana: 'う', vacancies: [1, 2, 0, 0, 0, null] });
    expect(sortByVacancy([a, b, c]).map((f) => f.id)).toEqual(['c', 'b', 'a']);
  });

  it('クラス年齢ごとに空きのある施設を数える', () => {
    const facilities = [facility({ vacancies: [1, 0, null, 0, 0, 0] }), facility({ vacancies: [2, 3, 0, 0, 0, 0] })];
    expect(openCountsByAge(facilities)).toEqual([2, 1, 0, 0, 0, 0]);
  });

  it('空きなし・対象外・共有枠を区別して表示する', () => {
    const body = renderWardPageBody(
      single([facility({ vacancies: [null, 1, 1, 0, 0, 0], sharedVacancy: { ages: [1, 2], count: 1 } })]),
      ward,
    );
    expect(body).toContain('<span class="visually-hidden">受入れ対象外</span>');
    expect(body).toContain(
      '<td class="vcell open" colspan="2"><span class="vcell-age" aria-hidden="true">1・2歳</span><span class="vcell-num">1</span>',
    );
    expect(body).toContain('<span class="visually-hidden">人（1・2歳で共有）</span>');
    expect(body).toContain('<span class="visually-hidden">空きなし</span>');
    expect(body).toContain('<p class="status status-open">空き 計1人</p>');
  });

  it('アプリと施設詳細ページへのリンクを出力する', () => {
    const body = renderWardPageBody(single([base]), ward);
    expect(body).toContain('href="/?ward=kita"');
    expect(body).toContain(`href="/?ward=kita&amp;facility=${base.id}"`);
    expect(body).toContain(`href="/facility/${base.id}/"`);
  });

  it('自分以外の区へのリンクを並べ、現在の区はパンくずにだけ出す', () => {
    const body = renderWardPageBody(data, ward);
    for (const other of data.wards.filter((w) => w.id !== ward.id)) {
      expect(body).toContain(`<a href="/${other.id}/">${other.name}</a>`);
    }
    expect(body.match(/href="\/kita\/"/g)).toHaveLength(1);
  });

  it('空きのある施設とない施設を分けて並べる', () => {
    const body = renderWardPageBody(
      single([
        facility({ id: 'kita-open', vacancies: [1, 0, 0, 0, 0, 0] }),
        facility({ id: 'kita-full', vacancies: [0, 0, 0, 0, 0, 0] }),
      ]),
      ward,
    );
    const openAt = body.indexOf('id="open-heading"');
    const fullAt = body.indexOf('id="full-heading"');
    expect(openAt).toBeGreaterThan(-1);
    expect(body.indexOf('facility-kita-open')).toBeGreaterThan(openAt);
    expect(body.indexOf('facility-kita-open')).toBeLessThan(fullAt);
    expect(body.indexOf('facility-kita-full')).toBeGreaterThan(fullAt);
    expect(body).toContain('facility-nursery facility-empty');
  });

  it('空きのない施設がなければそのグループを出さない', () => {
    const body = renderWardPageBody(single([facility({ vacancies: [1, 0, 0, 0, 0, 0] })]), ward);
    expect(body).not.toContain('id="full-heading"');
  });

  it('年齢別サマリーのバーは最多の年齢を100%として10%刻みにする', () => {
    expect(barClass(0, 15)).toBe('bar-0');
    expect(barClass(1, 15)).toBe('bar-10');
    expect(barClass(7, 15)).toBe('bar-50');
    expect(barClass(15, 15)).toBe('bar-100');
    expect(barClass(0, 0)).toBe('bar-0');
  });

  it('入所日の警告は隠した状態で出力し、表示はブラウザで判定する', () => {
    expect(renderWardPageBody(data, ward)).toMatch(
      new RegExp(`<p class="expiry" role="note" data-admission-date="${ward.admissionDate}" hidden>`),
    );
  });

  it('施設の文字列をエスケープする', () => {
    const body = renderWardPageBody(
      single([facility({ name: '<script>x</script>', note: 'a&b', website: 'https://example.com/?a=1&b="2"' })]),
      ward,
    );
    expect(body).not.toContain('<script>x');
    expect(body).toContain('&lt;script&gt;x&lt;/script&gt;');
    expect(body).toContain('a&amp;b');
    expect(body).toContain('href="https://example.com/?a=1&amp;b=&quot;2&quot;"');
  });

  it('施設を ChildCare の ItemList として構造化データに載せる', () => {
    const head = renderWardPageHead(single([base]), ward);
    const json = [...head.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/g)].map((m) => JSON.parse(m[1]));
    expect(json.map((j) => j['@type'])).toEqual(['BreadcrumbList', 'ItemList']);
    expect(json[1].itemListElement[0].item).toMatchObject({
      '@type': 'ChildCare',
      name: base.name,
      url: `https://osaka.hoiku-map.com/facility/${base.id}/`,
      telephone: base.phone,
      geo: { latitude: base.lat, longitude: base.lng },
    });
  });
});
