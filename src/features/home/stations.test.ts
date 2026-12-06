import { describe, expect, it } from 'vitest';
import * as v from 'valibot';
import rawData from '../../data/facilities.json';
import { HomeSchema, inOsakaCity } from '../../schema';
import { FEATURED_STATIONS, OSAKA_STATIONS, filterStations, findExactStation, stationToHome } from './stations';

const names = (stations: readonly { name: string }[]) => stations.map((station) => station.name);

describe('OSAKA_STATIONS', () => {
  it('各駅は一意の id と表示に必要な項目を持ち、大阪市内の自宅として使える', () => {
    expect(new Set(OSAKA_STATIONS.map((station) => station.id)).size).toBe(OSAKA_STATIONS.length);
    for (const station of OSAKA_STATIONS) {
      expect(station.name, station.id).not.toBe('');
      expect(station.name, station.id).not.toMatch(/駅$/);
      expect(station.kana, station.id).toMatch(/^[ぁ-ゖー]+$/);
      expect(station.ward, station.id).toMatch(/区$/);
      expect(station.lines.length, station.id).toBeGreaterThan(0);
      expect(inOsakaCity(station), station.id).toBe(true);
      expect(v.safeParse(HomeSchema, stationToHome(station)).success, station.id).toBe(true);
    }
  });

  it('大阪市の全24区に駅がある', () => {
    const wards = new Set(OSAKA_STATIONS.map((station) => station.ward));
    expect([...wards].sort()).toEqual(rawData.wards.map((ward) => ward.name).sort());
  });

  it('主要駅は全駅の一部', () => {
    expect(FEATURED_STATIONS.length).toBeGreaterThan(0);
    for (const station of FEATURED_STATIONS) expect(OSAKA_STATIONS).toContain(station);
  });
});

describe('stationToHome', () => {
  it('駅名に「駅」を付けたラベルと駅の座標を返す', () => {
    const umeda = OSAKA_STATIONS.find((station) => station.name === '梅田')!;
    expect(stationToHome(umeda)).toEqual({ lat: umeda.lat, lng: umeda.lng, label: '梅田駅' });
  });
});

describe('filterStations', () => {
  it('空の入力では全駅を返す', () => {
    expect(filterStations('')).toBe(OSAKA_STATIONS);
    expect(filterStations('  ')).toBe(OSAKA_STATIONS);
  });

  it('漢字・ひらがな・カタカナ・「駅」付きの駅名で絞り込む', () => {
    for (const query of ['新大阪', 'しんおおさか', 'シンオオサカ', '新大阪駅']) {
      expect(names(filterStations(query)), query).toEqual(['新大阪']);
    }
  });

  it('区名と路線名でも絞り込む', () => {
    expect(names(filterStations('鶴見区')).sort()).toEqual(['放出', '鶴見緑地'].sort());
    const midosuji = filterStations('御堂筋線');
    expect(names(midosuji)).toEqual(expect.arrayContaining(['梅田', '難波', '天王寺', '新大阪']));
    for (const station of midosuji) expect(station.lines).toContain('御堂筋線');
  });

  it('空白区切りの語をすべて満たす駅だけを返す', () => {
    expect(names(filterStations('御堂筋線 淀川区')).sort()).toEqual(['東三国', '新大阪', '西中島南方'].sort());
  });

  it('該当がなければ空', () => {
    expect(filterStations('存在しない駅')).toEqual([]);
  });
});

describe('findExactStation', () => {
  it('駅名か読みが完全に一致する駅を返す', () => {
    for (const query of ['梅田', '梅田駅', ' うめだ ', 'ウメダ駅']) {
      expect(findExactStation(query)?.name, query).toBe('梅田');
    }
  });

  it('住所や部分一致では null を返す', () => {
    expect(findExactStation('中之島1-3')).toBeNull();
    expect(findExactStation('梅')).toBeNull();
    expect(findExactStation('駅')).toBeNull();
    expect(findExactStation('')).toBeNull();
  });
});
