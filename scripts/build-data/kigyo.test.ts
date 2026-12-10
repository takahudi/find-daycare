import { describe, expect, it } from 'vitest';
import type { KigyoDetail } from '../data-schema.ts';
import { matchKigyo } from './kigyo.ts';

const detail = (name: string, address: string, phone: string | null): KigyoDetail => ({
  wardTag: '(06西区)',
  phone,
  monthlyUpTo: '2歳',
  hours: { weekday: '08:00〜19:00' },
  capacity: 12,
  freeOfCharge: true,
  name,
  type: '企業主導型保育事業',
  address,
  page: 1,
});

const SHINMACHI = detail('企業主導型保育園COCOROHOIKUEN新町園', '大阪市西区新町1-19-3 サンライズ新町ビル1･2F', '06-6539-8484');
const MINAMIHORIE = detail('企業主導型保育園COCOROHOIKUEN南堀江園', '大阪市西区南堀江3-7-12 エムテック南堀江1階', '06-6556-6323');
const KITAHORIE = detail('グローバル北堀江保育園', '大阪市西区北堀江1-10-13-102', '06-6585-7817');
const MINAMIHORIE2 = detail('グローバル南堀江第２保育園', '大阪市西区南堀江1-15-9', '06-6585-7817');
const details = [SHINMACHI, MINAMIHORIE, KITAHORIE, MINAMIHORIE2];

describe('企業主導型を市の一覧と対応付ける', () => {
  it('姉妹園が本部の電話番号を共通で載せていても、所在地の一致する園に対応付ける', () => {
    expect(matchKigyo(details, '西区', '06-6539-8484', '南堀江3-7-12')).toEqual({
      detail: MINAMIHORIE,
      by: 'address-over-phone',
      phoneOwners: [SHINMACHI],
    });
  });

  it('電話番号と所在地が同じ園に当たれば電話番号で対応付ける', () => {
    expect(matchKigyo(details, '西区', '06-6539-8484', '新町1-19-3')).toEqual({ detail: SHINMACHI, by: 'phone' });
  });

  it('同じ電話番号の園が複数あっても、所在地の一致する園に対応付ける', () => {
    expect(matchKigyo(details, '西区', '06-6585-7817', '北堀江1-10-13 北堀江コレット1階')).toEqual({
      detail: KITAHORIE,
      by: 'phone',
    });
    expect(matchKigyo(details, '西区', '06-6585-7817', '南堀江1-15-9')).toEqual({ detail: MINAMIHORIE2, by: 'phone' });
  });

  it('電話番号が市の一覧にないときは所在地で対応付ける', () => {
    expect(matchKigyo(details, '西区', '06-0000-0000', '南堀江3-7-12')?.by).toBe('address');
  });

  it('市の一覧に電話番号がない園は所在地で対応付ける', () => {
    const noPhone = detail('西大阪保育園', '大阪市西区九条1-1-1', null);
    expect(matchKigyo([...details, noPhone], '西区', '06-0000-0000', '九条1-1-1')).toEqual({ detail: noPhone, by: 'address' });
  });

  it.each(['', '（建物名のみ）'])('所在地が読めない（%j）ときは電話番号が1園だけを指すときに限って対応付ける', (shortAddress) => {
    expect(matchKigyo(details, '西区', '06-6539-8484', shortAddress)?.by).toBe('phone');
    expect(matchKigyo(details, '西区', '06-6585-7817', shortAddress)).toBeUndefined();
    expect(
      matchKigyo([...details, detail('番地なし', '', '06-1111-1111')], '西区', '06-0000-0000', shortAddress),
    ).toBeUndefined();
  });
});
