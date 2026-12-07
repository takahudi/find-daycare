import { readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import * as v from 'valibot';
import { describe, expect, it } from 'vitest';
import { DatasetSchema, type Dataset, type Facility } from '../../src/schema.ts';
import { buildTopOgCard, ogImageMeta, renderOgPng, renderOgSvg } from './og-image.ts';

const data = v.parse(DatasetSchema, JSON.parse(readFileSync('src/data/facilities.json', 'utf8')));
const [kita, chuo] = ['kita', 'chuo'].map((id) => data.wards.find((w) => w.id === id)!);
const base = data.facilities.find((f) => f.ward === 'kita')!;

function facility(id: string, vacancies: Facility['vacancies']): Facility {
  return { ...base, id, vacancies, sharedVacancy: null };
}

/** 北区・中央区に4施設（うち空きあり3施設） */
const small: Dataset = {
  ...data,
  wards: [kita, { ...chuo, vacancyFor: kita.vacancyFor }],
  facilities: [
    facility('a', [1, 0, 0, 0, 0, 0]),
    facility('b', [0, 0, 0, 0, 0, 2]),
    facility('c', [0, 0, 0, 0, 0, 0]),
    facility('d', [0, 3, null, 0, 0, 0]),
  ],
};

/** resvg が書き出す 8bit RGB/RGBA の PNG を画素に戻す */
function decodePng(png: Uint8Array) {
  const buf = Buffer.from(png);
  const width = buf.readUInt32BE(16);
  const height = buf.readUInt32BE(20);
  const bpp = buf[25] === 6 ? 4 : 3;
  const idat: Buffer[] = [];
  for (let off = 8; off < buf.length; off += 12 + buf.readUInt32BE(off)) {
    if (buf.toString('latin1', off + 4, off + 8) === 'IDAT') idat.push(buf.subarray(off + 8, off + 8 + buf.readUInt32BE(off)));
  }
  const raw = inflateSync(Buffer.concat(idat));
  const stride = width * bpp;
  const out = Buffer.alloc(height * stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    for (let i = 0; i < stride; i++) {
      const a = i >= bpp ? out[y * stride + i - bpp] : 0;
      const b = y > 0 ? out[(y - 1) * stride + i] : 0;
      const c = i >= bpp && y > 0 ? out[(y - 1) * stride + i - bpp] : 0;
      const p = a + b - c;
      const paeth =
        Math.abs(p - a) <= Math.abs(p - b) && Math.abs(p - a) <= Math.abs(p - c) ? a : Math.abs(p - b) <= Math.abs(p - c) ? b : c;
      out[y * stride + i] = raw[y * (stride + 1) + 1 + i] + [0, a, b, (a + b) >> 1, paeth][filter];
    }
  }
  const hex = (x: number, y: number) =>
    '#' + [...out.subarray(y * stride + x * bpp, y * stride + x * bpp + 3)].map((n) => n.toString(16).padStart(2, '0')).join('');
  return { width, height, hex };
}

/** 右上の入所月バッジの範囲（背景と違う画素の左右端）と、その中の文字（濃い画素）の左右端 */
function badgeExtent(png: Uint8Array) {
  const { hex } = decodePng(png);
  const xs = (pred: (x: number, y: number) => boolean) => {
    const hits: number[] = [];
    for (let y = 36; y <= 80; y++) for (let x = 700; x < 1200; x++) if (pred(x, y)) hits.push(x);
    return hits.length ? { left: Math.min(...hits), right: Math.max(...hits) } : null;
  };
  return {
    pill: xs((x, y) => hex(x, y) !== '#f1f3f7'),
    text: xs((x, y) => [1, 3, 5].every((i) => parseInt(hex(x, y).slice(i, i + 2), 16) < 0x50)),
  };
}

describe('buildTopOgCard', () => {
  it('対象エリア・掲載施設数・空きのある施設数と代替テキストを入れる', () => {
    const card = buildTopOgCard(small);
    expect(card.siteHost).toBe('osaka.hoiku-map.com');
    expect(card.headingLines).toEqual(['大阪市の保育園', '空き状況マップ']);
    expect(card.metrics).toEqual([
      { label: '対象エリア', value: '2区', tone: 'default' },
      { label: '掲載施設', value: '4', unit: '施設', tone: 'default' },
      { label: '空きあり', value: '3', unit: '施設', tone: 'open' },
    ]);
    expect(card.alt).toBe('大阪市の保育園 空き状況マップ（2区・4施設・空きあり3施設）');
  });

  it('全区で入所月が同じならバッジに出し、区ごとに違えば出さない', () => {
    expect(buildTopOgCard(small).badge).toBe(kita.vacancyFor);
    expect(buildTopOgCard({ ...small, wards: [kita, { ...chuo, vacancyFor: '12月1日入所用' }] }).badge).toBeNull();
  });
});

describe('renderOgSvg', () => {
  const card = buildTopOgCard(small);

  it('文字列を XML としてエスケープする', () => {
    const svg = renderOgSvg({ ...card, headingLines: ['<b>&', '"x"'], badge: "1月'用" });
    expect(svg).toContain('&lt;b&gt;&amp;');
    expect(svg).toContain('&quot;x&quot;');
    expect(svg).toContain('1月&#39;用');
    expect(svg).not.toContain('<b>');
    expect(() => renderOgPng(svg)).not.toThrow();
  });

  it('バッジが null なら右上に何も描かない', () => {
    const svg = renderOgSvg({ ...card, badge: null });
    expect(svg).not.toContain(kita.vacancyFor);
    expect(badgeExtent(renderOgPng(svg))).toEqual({ pill: null, text: null });
  });

  it('入所月の文字が長くてもバッジの枠に余白つきで収まり、右端は揃う', () => {
    const [short, long] = ['1月1日入所用', '12月1日入所用'].map((badge) =>
      badgeExtent(renderOgPng(renderOgSvg({ ...card, badge }))),
    );
    for (const { pill, text } of [short, long]) {
      expect(pill!.right).toBeLessThanOrEqual(1129);
      expect(text!.left - pill!.left).toBeGreaterThanOrEqual(30);
      expect(pill!.right - text!.right).toBeGreaterThanOrEqual(16);
    }
    expect(long.pill!.left).toBeLessThan(short.pill!.left);
    expect(long.pill!.right).toBe(short.pill!.right);
  });
});

describe('ogImageMeta', () => {
  it('/assets/ 以下に SVG のハッシュつきの名前で置く', () => {
    const meta = ogImageMeta(small);
    expect(meta.path).toMatch(/^\/assets\/og-[0-9a-f]{8}\.png$/);
    expect(meta.fileName).toBe(meta.path.slice(1));
    expect(meta.url).toBe(`https://osaka.hoiku-map.com${meta.path}`);
    expect([meta.width, meta.height]).toEqual([1200, 630]);
    expect(meta.alt).toBe('大阪市の保育園 空き状況マップ（2区・4施設・空きあり3施設）');
  });

  it('同じデータなら同じ名前、データが変われば別の名前になる', () => {
    expect(ogImageMeta(small).path).toBe(ogImageMeta(structuredClone(small)).path);
    expect(ogImageMeta({ ...small, facilities: small.facilities.slice(1) }).path).not.toBe(ogImageMeta(small).path);
    expect(ogImageMeta({ ...small, wards: [kita, chuo].map((w) => ({ ...w, vacancyFor: '12月1日入所用' })) }).path).not.toBe(
      ogImageMeta(small).path,
    );
  });
});

describe('renderOgPng', () => {
  it('1200×630 の PNG に背景・左端の帯・空きありの数値を描く', () => {
    const png = renderOgPng(ogImageMeta(data).svg);
    expect([...png.subarray(0, 8)]).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const { width, height, hex } = decodePng(png);
    expect([width, height]).toEqual([1200, 630]);
    expect(hex(8, 300)).toBe('#1f3a8a');
    expect(hex(300, 150)).toBe('#f1f3f7');
    expect(hex(300, 600)).toBe('#f1f3f7');
    // 空きありの数値（3列目）は緑で描く
    const greens = Array.from({ length: 300 * 60 }, (_, i) => hex(850 + (i % 300), 540 + Math.floor(i / 300)));
    expect(greens).toContain('#0f7a45');
  });
});
