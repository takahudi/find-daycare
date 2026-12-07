import { describe, expect, it } from 'vitest';
import type { KigyoDetail } from '../data-schema.ts';
import { matchKigyo } from './kigyo.ts';

const detail = (name: string, address: string, phone: string): KigyoDetail => ({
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
const details = { '06-6539-8484': SHINMACHI, '06-6556-6323': MINAMIHORIE };

describe('企業主導型を市の一覧と対応付ける', () => {
  it('姉妹園が本部の電話番号を共通で載せていても、所在地の一致する園に対応付ける', () => {
    expect(matchKigyo(details, '西区', '06-6539-8484', '南堀江3-7-12')).toEqual({
      detail: { ...MINAMIHORIE, phone: '06-6556-6323' },
      by: 'address-over-phone',
    });
  });

  it('電話番号と所在地が同じ園に当たれば電話番号で対応付ける', () => {
    expect(matchKigyo(details, '西区', '06-6539-8484', '新町1-19-3')).toEqual({
      detail: { ...SHINMACHI, phone: '06-6539-8484' },
      by: 'phone',
    });
  });

  it('電話番号が市の一覧にないときは所在地で対応付ける', () => {
    expect(matchKigyo(details, '西区', '06-0000-0000', '南堀江3-7-12')?.by).toBe('address');
  });

  it.each(['', '（建物名のみ）'])('所在地が読めない（%j）ときは電話番号だけで対応付ける', (shortAddress) => {
    expect(matchKigyo(details, '西区', '06-6539-8484', shortAddress)?.by).toBe('phone');
    expect(
      matchKigyo({ ...details, x: detail('番地なし', '', '06-1111-1111') }, '西区', '06-0000-0000', shortAddress),
    ).toBeUndefined();
  });
});
