import { describe, expect, it } from 'vitest';
import type { ListedFacility } from './inputs.ts';
import { matchListedFacility } from './licensed.ts';

const row = (detailType: string, name: string, address: string, phone: string): ListedFacility => ({
  detailType,
  ownership: '私立',
  name,
  postalCode: '530-0000',
  address,
  phone,
  operator: '社会福祉法人 A会',
});

// 2026-12-04 取得の施設一覧（list.xlsx）の行から
const NEIRO = row('保育所', '音色つばさ保育園', '北区本庄東1-24-9', '06-6373-0283');
const AMANE = row('保育所', '天音つばさ保育園', '北区東天満1-4-5', '06-6882-0283');
const IKUWA_KODOMOEN = row('幼稚園型認定こども園', '認定こども園 育和学園幼稚園', '東住吉区西今川1-19-2', '06-6713-0552');
const IKUWA_SMALL = row('小規模保育事業者―A型', '育和学園小規模保育園', '東住吉区今川4-7-22', '06-6708-3660');
const SHINAI = row('幼保連携型認定こども園', '認定こども園 大阪信愛学院幼稚園', '城東区古市2-7-30', '06-6939-4391');
const SHINAI_BRANCH = row(
  '幼保連携型認定こども園(分園)',
  '幼保連携型認定こども園 大阪信愛学院幼稚園 分園',
  '城東区古市2-8-6',
  '06-6939-8715',
);
const NANIWA = row('小規模保育事業者―A型', 'なにわのもり北堀江保育園', '西区北堀江4-3-14 公文書館内', '06-6684-9002');
const SUZUNOE = row('保育所', '鈴の音保育園', '西区九条南3-1-7', '06-4393-1110');
const SUZUNOE_1 = row('保育所(分園)', '鈴の音保育園 第1分園', '西区九条1-29-2', '06-4393-1110');
const SUZUNOE_2 = row('保育所(分園)', '鈴の音保育園 第2分園', '西区九条1-29-2', '06-4393-1110');
const HASUMI = row('保育所型認定こども園(分園)', '蓮美幼児学園 てんまばしキンダースクール', '中央区石町2-1-7', '06-6946-1154');
const SUGINA = row('保育所型認定こども園(分園)', '認定こども園 すぎな保育園ながれまち園', '平野区流町4-11-5', '06-6704-5566');

describe('空き情報CSVの施設を施設一覧の行と対応付ける', () => {
  it('CSVの電話番号が姉妹園のものでも、施設名の一致する行に対応付ける', () => {
    expect(
      matchListedFacility([NEIRO, AMANE], {
        wardName: '北区',
        name: '天音つばさ保育園',
        address: '北区東天満1-4-5',
        phone: '06-6373-0283',
        facilityType: 'nursery',
      }),
    ).toBe(AMANE);
  });

  it('電話番号が同じでも施設種別が合わない行には対応付けない', () => {
    expect(
      matchListedFacility([IKUWA_KODOMOEN, IKUWA_SMALL], {
        wardName: '東住吉区',
        name: '育和学園小規模保育園',
        address: '東住吉区今川4-7-22',
        phone: '06-6713-0552',
        facilityType: 'community',
      }),
    ).toBe(IKUWA_SMALL);
  });

  it('本園の名前のCSVの行を、電話番号の同じ分園の行に対応付けない', () => {
    expect(
      matchListedFacility([SHINAI, SHINAI_BRANCH], {
        wardName: '城東区',
        name: '認定こども園 大阪信愛学院幼稚園',
        address: '城東区古市2-7-30',
        phone: '06-6939-8715',
        facilityType: 'kodomoen',
      }),
    ).toBe(SHINAI);
  });

  it('分園の名前のCSVの行は本園ではなく、所在地の一致する分園の行に対応付ける', () => {
    expect(
      matchListedFacility([SUZUNOE, SUZUNOE_1, SUZUNOE_2], {
        wardName: '西区',
        name: '鈴の音保育園 分園',
        address: '西区九条1-29-2',
        phone: '06-4393-1110',
        facilityType: 'nursery',
      }),
    ).toBe(SUZUNOE_1);
  });

  it('所在地の「4丁目11番5号」と「4-11-5」を同じ番地とみなす', () => {
    expect(
      matchListedFacility([SUGINA], {
        wardName: '平野区',
        name: '認定こども園 すぎな保育園 ながれまち園(分園)',
        address: '平野区流町4丁目11番5号 インペリアルシャトー101',
        phone: '06-6707-3311',
        facilityType: 'kodomoen',
      }),
    ).toBe(SUGINA);
  });

  it('一覧の施設種別だけが分園の行も、名前が一致すれば対応付ける', () => {
    expect(
      matchListedFacility([HASUMI], {
        wardName: '中央区',
        name: '蓮美幼児学園てんまばしキンダースクール',
        address: '中央区石町2-1-7 天満橋グリーンコーポラス106',
        phone: '06-6946-1154',
        facilityType: 'kodomoen',
      }),
    ).toBe(HASUMI);
  });

  it('一覧にない施設は、所在地と電話番号が同じ別種別の施設に対応付けない', () => {
    expect(
      matchListedFacility([NANIWA], {
        wardName: '西区',
        name: 'なにわのもり保育園送迎ステーション',
        address: '西区北堀江4-3-14',
        phone: '06-6684-9002',
        facilityType: 'nursery',
      }),
    ).toBeUndefined();
  });

  it('一覧の名前に法人名が付いていても、電話番号が同じなら対応付ける', () => {
    const listed = row('幼稚園型認定こども園', '学校法人A学園 認定こども園 すみれ幼稚園', '北区天満1-1-1', '06-1234-5678');
    expect(
      matchListedFacility([listed], {
        wardName: '北区',
        name: 'すみれ幼稚園',
        address: '北区天満9-9-9',
        phone: '06-1234-5678',
        facilityType: 'kodomoen',
      }),
    ).toBe(listed);
  });
});
