import { describe, expect, it } from 'vitest';
import type { Facility } from '../schema';
import {
  matchesCloseTime,
  matchesHoursFlags,
  matchesQuery,
  matchesServices,
  normalizeSearchText,
  parseTimeRange,
} from './facility-filters';

const facility = (overrides: Partial<Facility> = {}): Facility => ({
  id: 'kita-1',
  ward: 'kita',
  wardName: '北区',
  name: 'ひまわり園',
  kana: 'ひまわりえん',
  facilityType: 'nursery',
  licensing: 'licensed',
  detailType: null,
  ownership: null,
  operator: null,
  postalCode: null,
  address: '大阪市北区',
  phone: '06-0000-0000',
  lat: 34.7,
  lng: 135.5,
  vacancies: [0, 0, 0, 0, 0, 0],
  sharedVacancy: null,
  capacity: null,
  hours: null,
  services: [],
  approvedOn: null,
  note: null,
  website: null,
  websiteLabel: null,
  infoPdfUrl: null,
  infoPdfLabel: null,
  vacancyHistory: [],
  ...overrides,
});
const withWeekday = (weekday: string) => facility({ hours: { weekday, saturday: null, holiday: null } });

describe('施設名の検索', () => {
  it('全角英数・半角カナ・カタカナ・大文字を同じ表記にそろえる', () => {
    expect(normalizeSearchText('ＡＢＣ　ﾋﾏﾜﾘ　ヒマワリ')).toBe('abc ひまわり ひまわり');
  });
  it('カタカナ・ひらがなの違いを無視して施設名かふりがなに含まれる語を探す', () => {
    expect(matchesQuery(facility(), 'ヒマワリ')).toBe(true);
    expect(matchesQuery(facility(), 'ﾋﾏﾜﾘ')).toBe(true);
    expect(matchesQuery(facility(), 'えん')).toBe(true);
    expect(matchesQuery(facility({ name: 'Sunny Kids', kana: '' }), 'ｓｕｎｎｙ')).toBe(true);
    expect(matchesQuery(facility(), 'さくら')).toBe(false);
  });
  it('空白で区切った語をすべて含む施設だけに当てはまる', () => {
    expect(matchesQuery(facility(), 'ひまわり　園')).toBe(true);
    expect(matchesQuery(facility(), 'ひまわり さくら')).toBe(false);
  });
  it('空や空白だけの検索語はすべての施設に当てはまる', () => {
    expect(matchesQuery(facility(), '')).toBe(true);
    expect(matchesQuery(facility(), ' 　 ')).toBe(true);
  });
});

describe('開園時間', () => {
  it('開始と終了の時刻を分で読む', () => {
    expect(parseTimeRange('07:30〜19:30')).toEqual({ start: 450, end: 1170, is24h: false });
    expect(parseTimeRange('22:00〜06:00')).toEqual({ start: 1320, end: 1800, is24h: false });
    expect(parseTimeRange('08:00〜08:00')).toMatchObject({ start: 480, is24h: true });
    expect(parseTimeRange('要相談')).toBeNull();
  });
  it('平日の終了時刻が指定以降の施設に当てはまり、24時間保育も含む', () => {
    expect(matchesCloseTime(withWeekday('07:00〜19:00'), '19:00')).toBe(true);
    expect(matchesCloseTime(withWeekday('07:00〜19:00'), '19:30')).toBe(false);
    expect(matchesCloseTime(withWeekday('07:30〜20:30'), '20:00')).toBe(true);
    expect(matchesCloseTime(withWeekday('08:00〜08:00'), '20:00')).toBe(true);
    expect(matchesCloseTime(facility(), '19:00')).toBe(false);
    expect(matchesCloseTime(facility(), null)).toBe(true);
  });
  it('7:00以前からは平日の開始時刻で判定し、24時間保育も含む', () => {
    expect(matchesHoursFlags(withWeekday('07:00〜18:00'), ['early7'])).toBe(true);
    expect(matchesHoursFlags(withWeekday('07:30〜18:30'), ['early7'])).toBe(false);
    expect(matchesHoursFlags(withWeekday('08:00〜08:00'), ['early7'])).toBe(true);
    expect(matchesHoursFlags(facility(), ['early7'])).toBe(false);
  });
  it('土曜保育は土曜の開園時間があれば当てはまる', () => {
    expect(
      matchesHoursFlags(facility({ hours: { weekday: '07:00〜19:00', saturday: '07:00〜18:00', holiday: null } }), ['saturday']),
    ).toBe(true);
    expect(matchesHoursFlags(withWeekday('07:00〜19:00'), ['saturday'])).toBe(false);
  });
  it('日祝・休日保育は認可施設の休日保育と企業主導型の日祝保育の両方に当てはまる', () => {
    expect(matchesHoursFlags(facility({ services: ['休日保育'] }), ['holiday'])).toBe(true);
    expect(
      matchesHoursFlags(
        facility({
          facilityType: 'kigyo',
          licensing: 'unlicensed',
          hours: { weekday: '07:00〜19:00', saturday: '07:00〜19:00', holiday: '08:00〜18:00' },
          services: ['日祝保育'],
        }),
        ['holiday'],
      ),
    ).toBe(true);
    expect(matchesHoursFlags(withWeekday('07:00〜19:00'), ['holiday'])).toBe(false);
  });
  it('複数の条件をすべて満たす施設だけに当てはまる', () => {
    const early = facility({ hours: { weekday: '07:00〜19:00', saturday: null, holiday: null } });
    expect(matchesHoursFlags(early, [])).toBe(true);
    expect(matchesHoursFlags(early, ['early7', 'saturday'])).toBe(false);
  });
});

describe('特別保育', () => {
  it('病児・病後児対応は病児対応型と病後児対応型のどちらにも当てはまる', () => {
    expect(matchesServices(facility({ services: ['病児対応型'] }), ['sick'])).toBe(true);
    expect(matchesServices(facility({ services: ['病後児対応型'] }), ['sick'])).toBe(true);
    expect(matchesServices(facility({ services: ['体調不良児対応型'] }), ['sick'])).toBe(false);
  });
  it('データの事業名で各サービスを判定する', () => {
    const all = facility({
      services: ['延長保育', '一時預かり', '体調不良児対応型', '障がい児保育', '地域子育て支援事業', '国の無償化対象'],
    });
    expect(matchesServices(all, ['extended', 'temporary', 'unwell', 'disability', 'community-support', 'free-care'])).toBe(true);
  });
  it('選んだサービスをすべて提供する施設だけに当てはまる', () => {
    const extended = facility({ services: ['延長保育'] });
    expect(matchesServices(extended, [])).toBe(true);
    expect(matchesServices(extended, ['extended'])).toBe(true);
    expect(matchesServices(extended, ['extended', 'temporary'])).toBe(false);
  });
});
