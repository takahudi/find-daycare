// 大阪市「地域の児童が利用できる認可外保育施設一覧（詳細）」PDFの1ページ分のテキストから、施設ごとの項目を読む。
import type { TextItem } from 'pdfjs-dist/types/src/display/api.js';
import type { KigyoDetail } from './data-schema.ts';
import type { PositionedText } from './pdf-text.ts';

type BlockField = 'name' | 'type' | 'address';
/** 施設種別は企業主導型以外もそのまま読む（読めた値の検査は extract-kigyo-details.ts） */
type KigyoBlock = Omit<KigyoDetail, BlockField | 'page'> & Partial<Pick<KigyoDetail, 'name' | 'address'>> & { type?: string };

const TIME = /^\d{1,2}:\d{2}$/;
const DATE = /^(平成|令和)\S*年\S*月\S*日$/;
const HOURS_LABELS: [keyof KigyoBlock['hours'], RegExp][] = [
  ['weekday', /^平 日/],
  ['saturday', /^土 曜/],
  ['holiday', /^日 ・ 祝/],
];

/** 値ブロックの先頭に付く区の見出し（例: "(05中央区)"） */
const isWardTag = (t: string) => /^\(\d{2}\S+区\)$/.test(t);

export function toPositionedTexts(items: TextItem[]): PositionedText[] {
  return items.map((i) => ({ s: i.str.trim(), x: i.transform[4], y: i.transform[5] })).filter((i) => i.s);
}

/** 施設種別の欄の値（凡例のページに載る5種類） */
export const NINKAGAI_FACILITY_TYPES = [
  '企業主導型保育事業',
  'その他認可外保育施設',
  'ベビーホテル',
  '事業所内保育事業',
  '幼稚園併設施設',
] as const;
export type NinkagaiFacilityType = (typeof NINKAGAI_FACILITY_TYPES)[number];
export const isNinkagaiFacilityType = (s: string | undefined): s is NinkagaiFacilityType =>
  (NINKAGAI_FACILITY_TYPES as readonly (string | undefined)[]).includes(s);

/** 見出しの列（「施 設 種 別」などを1文字ずつ置いた列）の右端 */
const LABEL_COLUMN_END = 135;

const sameRow = (a: PositionedText, b: PositionedText) => Math.abs(a.y - b.y) <= 2;

/**
 * 1施設分（ページの上段または下段）のトークン列から各項目を読む。
 * テキストの出現順は見た目の順と違うことがある（北区のリトカ知育保育園 梅田24時間園）ので、
 * 値は見出しとの位置関係で読む。開所時間などの見出しと値が1つの文字列内で並ぶ欄だけ出現順で読む。
 */
function parseBlock(items: PositionedText[]): KigyoBlock {
  const tokens = items.map((i) => i.s);
  const heads = items.filter((i) => i.x < LABEL_COLUMN_END);
  const labelRow = (label: string) =>
    heads.find(
      (h) =>
        heads
          .filter((o) => sameRow(o, h))
          .sort((a, b) => a.x - b.x)
          .map((o) => o.s)
          .join('')
          .replace(/\s+/g, '') === label,
    );
  // 見出しと同じ行の値を左から順に。施設所在地の欄だけは2行（郵便番号が見出しより上、住所が下）
  const valuesBeside = (label: string, within = 2) => {
    const at = labelRow(label);
    return at
      ? items
          .filter((i) => i.x >= LABEL_COLUMN_END && Math.abs(i.y - at.y) <= within)
          .sort((a, b) => (sameRow(a, b) ? a.x - b.x : b.y - a.y))
          .map((i) => i.s)
      : [];
  };
  // 電話番号の行の右には事業開始日の欄が続く
  const [phone] = valuesBeside('電話番号');
  // 電話番号の欄が空欄の施設（西淀川区の西大阪保育園）もあるので、番号の形のときだけ電話番号とする
  const block: KigyoBlock = {
    wardTag: tokens[0],
    phone: phone && /^0\d+-\d+-\d+$/.test(phone) ? phone : null,
    hours: {},
    capacity: null,
    monthlyUpTo: null,
    freeOfCharge: null,
  };
  // 出現順で読むと、施設名には「証明書あり」が、事業開始日には同じ段の「証明書発行日」の日付が入ることがある
  const dateBeside = (label: RegExp) => {
    const at = items.find((i) => label.test(i.s));
    return at && items.find((i) => sameRow(i, at) && DATE.test(i.s))?.s;
  };
  const typeLabel = labelRow('施設種別');
  if (typeLabel) {
    // 施設名は区の見出しと「施設種別」の行の間の1行（同じ行の複数の文字列に分かれていることがある）
    const nameRow = items.filter((i) => i.y > typeLabel.y + 5 && i.y < items[0].y - 5).sort((a, b) => a.x - b.x);
    if (nameRow.length) block.name = nameRow.map((i) => i.s).join(' ');
  }
  const startedOn = dateBeside(/^始\s*日$/);
  if (startedOn) block.startedOn = startedOn;
  const certifiedOn = dateBeside(/^証\s*明\s*書\s*発\s*行\s*日$/);
  if (certifiedOn) block.certifiedOn = certifiedOn;
  const [type] = valuesBeside('施設種別');
  if (type) block.type = type;
  const [postalCode, ...address] = valuesBeside('施設所在地', 12);
  if (postalCode && /^\d{3}-\d{4}$/.test(postalCode) && address.length) {
    block.postalCode = postalCode;
    block.address = address.join(' ');
  }
  // 設置者名は「株式会社」「〇〇」のように分かれていることがある
  const operator = valuesBeside('設置者').join(' ').normalize('NFKC').replace(/\s+/g, ' ').trim();
  if (operator) block.operator = operator;
  for (let j = 0; j < tokens.length; j++) {
    const t = tokens[j];
    const label = HOURS_LABELS.find(([, re]) => re.test(t))?.[0];
    if (label) {
      // 「8:00 / ～ 当日 / 19:00」または「18:00 / ～ 翌 / 3:00」。時間がなければ「～」のみ
      const [open, sep, close] = tokens.slice(j + 1, j + 4);
      if (TIME.test(open) && TIME.test(close)) {
        block.hours[label] = `${open.padStart(5, '0')}〜${sep.includes('翌') ? '翌' : ''}${close.padStart(5, '0')}`;
      }
    } else if (t === '月極保育' && /^～ ./.test(tokens[j + 1])) {
      block.monthlyUpTo = tokens[j + 1].replace(/^～\s*/, '');
    } else if (/^\d+名$/.test(t)) {
      block.capacity = Number(t.replace('名', ''));
    } else if (/^国の無償化対象/.test(t)) {
      block.freeOfCharge = t === '国の無償化対象';
    }
  }
  return block;
}

/**
 * 1ページに上下2施設が載るが、テキストの出現順は上下の施設で入り組むことがある。
 * 各施設の区見出し（"(05中央区)" など）の縦位置でページを段に分け、段ごとに読む。
 */
export function parsePage(items: PositionedText[]): KigyoBlock[] {
  const tags = items.filter((i) => isWardTag(i.s)).sort((a, b) => b.y - a.y);
  // トークンが属する段 = そのトークンより上にある見出しのうち最も近いもの（見出しは段の最上部にある）
  const regionOf = (item: PositionedText) => tags.filter((t) => t.y + 5 >= item.y).at(-1);
  return tags.map((tag) => parseBlock([tag, ...items.filter((i) => i !== tag && regionOf(i) === tag)]));
}
