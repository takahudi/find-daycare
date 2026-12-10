import type { CellValue } from './types.ts';
import type { Facility } from '../../src/schema.ts';

// 見出しの施設名の列は「施設名」「保育事業所名」「施設・事業名」（城東区）「名称」（東住吉区）など
export const HEADER_NAME = /施設名|事業所名|施設・事業名|^名称$/;

export const normName = (s: string) =>
  s
    .normalize('NFKC')
    .replace(/\s+/g, '')
    .replace(/^(?:幼保連携型|幼稚園型|保育所型)?認定こども園/, '')
    .replace(/[（(]夜間[)）]/, '');
export const normPhone = (s: string) => s.normalize('NFKC').replace(/\D/g, '').replace(/^06/, '');
/**
 * 町名と番地までの所在地。「靭」「靱」の異体字、「2丁目8番14号」と「2-8-14」の書き方の違い、
 * 部屋番号を番地に続けて書くか（1-15-9-201）建物名の後に書くかの違いを吸収する
 */
export function addressKey(address: string, wardName: string) {
  return address
    .normalize('NFKC')
    .replace(/^大阪市/, '')
    .replace(new RegExp(`^${wardName}`), '')
    .replace(/靭/g, '靱')
    .replace(/[一二三四五六七八九](?=丁目)/g, (n) => String('一二三四五六七八九'.indexOf(n) + 1))
    .replace(/(\d)(?:丁目|番地?)(?=\d)/g, '$1-')
    .replace(/[－ー―]/g, '-')
    .match(/^\D+\d+(?:-\d+)*/)?.[0];
}
/**
 * 資料どうしの所在地の食い違いを調べるための addressKey。対応付けには使わない。
 * 町名・番地の中の空白、「ケ」「ヶ」・「ノ」「之」の書き分け、「玉津二-11」の漢数字、町名の末尾の「町」の有無（「東野田」「東野田町」）を吸収する
 */
export const comparableAddressKey = (address: string, wardName: string) =>
  addressKey(
    address
      .normalize('NFKC')
      // 「千代崎 1 -15 -8」「今福西 1-16-4」の空白。番地と階の間の空白（「1-1-31 6階」）は残す
      .replace(/\s*-\s*/g, '-')
      .replace(/(\D)\s+(?=\d)/g, '$1')
      .replace(/ケ/g, 'ヶ')
      .replace(/[ノ之]/g, 'の')
      .replace(/[一二三四五六七八九](?=[-－ー―])/g, (n) => String('一二三四五六七八九'.indexOf(n) + 1)),
    wardName,
  )?.replace(/町(?=\d)/, '');
export const cell = (v: CellValue) => String(v).normalize('NFKC').replace(/\s+/g, ' ').trim();

export const vacancy = (v: CellValue): number | null => {
  // 「2名」（大正区の企業主導型）のように単位を付けた値もある
  const t = String(v ?? '')
    .normalize('NFKC')
    .trim()
    .replace(/^(\d+)\s*[名人]$/, '$1');
  // 「※2」のような注記参照は、その施設では受け付けていない（他区の本園で保育など）年齢。注記は ward-details.json に転記する
  // 「無し」（西区）・「×」（城東区）はその年齢のクラスがない（受入れをしていない）
  if (t === '' || /^[-－―ー‐]$/.test(t) || /^※\d*$/.test(t) || t === '無し' || t === '×') return null;
  const n = Number(t);
  if (!Number.isFinite(n)) throw new Error(`unexpected vacancy value: ${v}`);
  return n;
};

/** 「1～2歳児で合計4人」「３歳～5歳で２名」のように複数の年齢で共有する空きの表記 */
export const parseShared = (v: CellValue): Facility['sharedVacancy'] => {
  const m = String(v ?? '')
    .normalize('NFKC')
    // 西区の表は「1 ~ 2 歳 児 で 合 計 3 人」のように1文字ずつ空白を挟むことがある
    .replace(/\s+/g, '')
    .match(/^(\d)歳?児?[～~〜-](\d)歳児?で(?:合計)?(\d+)[人名]$/);
  if (!m) return null;
  const [from, to, count] = m.slice(1).map(Number);
  return { ages: Array.from({ length: to - from + 1 }, (_, k) => from + k), count };
};

/** 区の表の施設名に付く「（注1）」などの注記参照や「【認定こども園】」（福島区）を外す */
export const stripNoteRef = (s: string) => s.replace(/[（(]注\d*[)）]/g, '').replace(/【[^】]*】/g, '');
