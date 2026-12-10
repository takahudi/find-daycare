import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { Dataset, Facility } from '../../src/schema.ts';
import { parseJson } from '../json.ts';
import { WARDS } from '../wards.ts';
import {
  auditCoordinateAddressMatches,
  auditDatasetDiff,
  auditDatasetInvariants,
  extractionDropIssues,
  failedGeocodeFacilityIds,
  formatAuditFinding,
  selectFacilitiesForGeocodeCheck,
  type AuditFinding,
} from './audit.ts';

// 緯度0.001度はおよそ111m
const facility = (id: string, overrides: Partial<Facility> = {}): Facility => ({
  id,
  ward: 'kita',
  wardName: '北区',
  name: `施設${id}`,
  kana: '',
  facilityType: 'nursery',
  licensing: 'licensed',
  detailType: '保育所',
  ownership: '民間',
  operator: '社会福祉法人',
  postalCode: '530-0001',
  address: `大阪市北区梅田${id.length}-1-1`,
  phone: '06-0000-0000',
  lat: 34.7,
  lng: 135.5,
  vacancies: [1, 0, 0, 0, 0, 0],
  sharedVacancy: null,
  capacity: { total: 60, byAge: [] },
  hours: { weekday: '07:00〜19:00', saturday: null, holiday: null },
  services: [],
  approvedOn: null,
  note: null,
  website: null,
  websiteLabel: null,
  infoPdfUrl: `https://example.com/${id}.pdf`,
  infoPdfLabel: '市の施設基本情報(PDF)',
  vacancyHistory: [],
  ...overrides,
});

const kigyo = (id: string, overrides: Partial<Facility> = {}) =>
  facility(id, { facilityType: 'kigyo', licensing: 'unlicensed', detailType: null, ownership: null, ...overrides });

const dataset = (facilities: Facility[]): Dataset => ({
  generatedAt: '2026-12-01T00:00:00.000Z',
  citySnapshot: '2026-12-01',
  wards: [],
  commonSources: [],
  facilities,
});

const codes = (findings: AuditFinding[]) => findings.map((f) => `${f.severity}:${f.code}:${f.facilityId ?? f.wardName}`);

describe('公開データの不整合（auditDatasetInvariants）', () => {
  it('整ったデータには何も出さない', () => {
    expect(auditDatasetInvariants(dataset([facility('a'), facility('b'), kigyo('k')]))).toEqual([]);
  });

  it('認可施設の分類と施設一覧の種別が合わない、または企業主導型に種別があれば error', () => {
    const findings = auditDatasetInvariants(
      dataset([
        facility('a', { facilityType: 'community', detailType: '保育所' }),
        facility('b', { facilityType: 'kodomoen', detailType: '幼保連携型認定こども園' }),
        kigyo('k', { detailType: '小規模保育事業A型' }),
      ]),
    );
    expect(codes(findings)).toEqual(['error:FACILITY_TYPE_DETAIL_MISMATCH:a', 'error:FACILITY_TYPE_DETAIL_MISMATCH:k']);
  });

  it('認可施設が同じPDFを共有していれば error。同じ所在地の昼間・夜間の保育所は除く', () => {
    const pdf = 'https://example.com/shared.pdf';
    expect(
      codes(
        auditDatasetInvariants(
          dataset([
            facility('a', { infoPdfUrl: pdf, address: '大阪市北区大淀中4-9-11' }),
            facility('b', { infoPdfUrl: pdf, address: '大阪市北区大淀中4-9-11' }),
          ]),
        ),
      ),
    ).toEqual(['error:DUPLICATE_SOURCE_DETAIL:b']);
    expect(
      auditDatasetInvariants(
        dataset([
          facility('a', { infoPdfUrl: pdf, address: '大阪市北区大淀中4-9-11' }),
          facility('b', { infoPdfUrl: pdf, address: '大阪市北区大淀中4-9-11', name: '大淀保育所 (夜間)' }),
        ]),
      ),
    ).toEqual([]);
  });

  it('企業主導型は同じPDFページで所在地も同じときだけ error（1ページに2施設載る）', () => {
    const page = 'https://example.com/list.pdf#page=72';
    expect(
      auditDatasetInvariants(
        dataset([
          kigyo('k1', { infoPdfUrl: page, address: '大阪市北区磯路2-1-2 ボンジュールアマデウス1F' }),
          kigyo('k2', { infoPdfUrl: page, address: '大阪市北区磯路2-1-2-201' }),
        ]),
      ),
    ).toEqual([]);
    expect(
      codes(
        auditDatasetInvariants(
          dataset([
            kigyo('k1', { infoPdfUrl: page, address: '大阪市北区磯路2-1-2 1F' }),
            kigyo('k2', { infoPdfUrl: page, address: '大阪市北区磯路2-1-2　1F' }),
          ]),
        ),
      ),
    ).toEqual(['error:DUPLICATE_SOURCE_DETAIL:k2']);
  });

  it('所在地が区名で始まらなければ error。仮園舎の毛馬保育所は除く', () => {
    const findings = auditDatasetInvariants(
      dataset([
        facility('a', { address: '大阪市旭区赤川2-16-9' }),
        facility('miyakojima-23102', {
          ward: 'miyakojima',
          wardName: '都島区',
          address: '大阪市旭区赤川2-16-9',
          postalCode: '535-0005',
        }),
      ]),
    );
    expect(codes(findings)).toEqual(['error:ADDRESS_WARD_MISMATCH:a']);
  });

  it('同じ丁目の施設の中央から800m以上離れた施設を warn', () => {
    const findings = auditDatasetInvariants(
      dataset([
        facility('a', { address: '大阪市北区梅田1-1-1' }),
        facility('b', { address: '大阪市北区梅田1丁目2番3号', lat: 34.7005 }),
        facility('c', { address: '大阪市北区梅田1-3-1', lat: 34.71 }),
        facility('d', { address: '大阪市北区梅田2-1-1', lat: 34.72 }),
      ]),
    );
    expect(codes(findings)).toEqual(['warn:CHOME_COORDINATE_OUTLIER:c']);
  });

  it('郵便番号の上3桁が区のものでなければ warn（北区は530と531）', () => {
    const findings = auditDatasetInvariants(
      dataset([
        facility('a', { postalCode: '531-0071' }),
        kigyo('k', { ward: 'miyakojima', wardName: '都島区', address: '大阪市都島区片町2-10-6', postalCode: '543-0025' }),
      ]),
    );
    expect(codes(findings)).toEqual(['warn:POSTAL_CODE_WARD_MISMATCH:k']);
  });

  it('空き人数の合計が定員を超えたら warn（共有枠のある施設は除く）', () => {
    const findings = auditDatasetInvariants(
      dataset([
        facility('a', { capacity: { total: 3, byAge: [] }, vacancies: [1, 1, 1, 1, 0, 0] }),
        facility('b', {
          capacity: { total: 3, byAge: [] },
          vacancies: [0, 0, 0, 2, 2, 2],
          sharedVacancy: { ages: [3, 4, 5], count: 2 },
        }),
      ]),
    );
    expect(codes(findings)).toEqual(['warn:VACANCY_EXCEEDS_CAPACITY:a']);
  });

  it('PDFがあるのに開所時間がない認可施設、市の一覧と対応付かないのに空きがある企業主導型を warn', () => {
    const findings = auditDatasetInvariants(
      dataset([
        facility('a', { hours: null }),
        facility('b', { hours: null, infoPdfUrl: null }),
        kigyo('k1', { infoPdfUrl: null }),
        kigyo('k2', { infoPdfUrl: null, vacancies: [null, null, null, null, null, null] }),
      ]),
    );
    expect(codes(findings)).toEqual(['warn:PDF_WITHOUT_HOURS:a', 'warn:KIGYO_VACANCY_WITHOUT_DETAIL:k1']);
  });

  it('警告の行は「[区] [コード] 内容」', () => {
    expect(
      formatAuditFinding({ severity: 'warn', code: 'LIST_UNMATCHED', wardName: '西区', message: '施設一覧に見つからない: A' }),
    ).toBe('[西区] [LIST_UNMATCHED] 施設一覧に見つからない: A');
  });
});

describe('前回のデータからの退行（auditDatasetDiff）', () => {
  const ward = (n: number, overrides: (i: number) => Partial<Facility> = () => ({})) =>
    Array.from({ length: n }, (_, i) => facility(`f${i}`, { address: `大阪市北区梅田1-${i}-1`, ...overrides(i) }));

  it('同じデータなら何も出さない', () => {
    expect(auditDatasetDiff(dataset(ward(20)), dataset(ward(20)))).toEqual([]);
  });

  it('区の施設数が5件以上、または3件以上かつ1割以上減ったら error', () => {
    expect(codes(auditDatasetDiff(dataset(ward(60)), dataset(ward(55))))).toEqual(['error:WARD_FACILITY_COUNT_DROP:北区']);
    expect(codes(auditDatasetDiff(dataset(ward(30)), dataset(ward(27))))).toEqual(['error:WARD_FACILITY_COUNT_DROP:北区']);
    expect(auditDatasetDiff(dataset(ward(60)), dataset(ward(56)))).toEqual([]);
    expect(auditDatasetDiff(dataset(ward(40)), dataset(ward(37)))).toEqual([]);
  });

  it('区の空き人数がすべて0か空欄になったら error', () => {
    const wiped = ward(10, () => ({ vacancies: [0, null, null, null, null, null] }));
    expect(codes(auditDatasetDiff(dataset(ward(10)), dataset(wiped)))).toEqual(['error:WARD_VACANCIES_WIPED:北区']);
  });

  it('施設の詳細情報がなくなったら warn し、定員か開所時間が3施設以上で同時になくなれば error', () => {
    const one = ward(10, (i) => (i === 0 ? { operator: null, postalCode: null } : {}));
    expect(codes(auditDatasetDiff(dataset(ward(10)), dataset(one)))).toEqual(['warn:FACILITY_DETAIL_REGRESSION:f0']);
    expect(auditDatasetDiff(dataset(ward(10)), dataset(one))[0].message).toContain('operator・postalCode');

    const three = ward(10, (i) => (i < 2 ? { hours: null } : i === 2 ? { capacity: null } : {}));
    expect(codes(auditDatasetDiff(dataset(ward(10)), dataset(three)))).toEqual([
      'warn:FACILITY_DETAIL_REGRESSION:f0',
      'warn:FACILITY_DETAIL_REGRESSION:f1',
      'warn:FACILITY_DETAIL_REGRESSION:f2',
      'error:WARD_DETAIL_REGRESSION_SPIKE:北区',
    ]);
  });

  it('所在地が変わったら warn', () => {
    const moved = ward(10, (i) => (i === 0 ? { address: '大阪市北区梅田9-9-9' } : {}));
    expect(codes(auditDatasetDiff(dataset(ward(10)), dataset(moved)))).toEqual(['warn:FACILITY_ADDRESS_CHANGED:f0']);
  });

  it('位置が200m以上動いたら warn。所在地が同じまま1500m以上動いたら error', () => {
    const near = ward(10, (i) => (i === 0 ? { lat: 34.703 } : {}));
    expect(codes(auditDatasetDiff(dataset(ward(10)), dataset(near)))).toEqual(['warn:FACILITY_POSITION_JUMPED:f0']);

    const far = ward(10, (i) => (i === 0 ? { lat: 34.72 } : {}));
    expect(codes(auditDatasetDiff(dataset(ward(10)), dataset(far)))).toEqual(['error:FACILITY_POSITION_JUMPED:f0']);

    const relocated = ward(10, (i) => (i === 0 ? { lat: 34.72, address: '大阪市北区梅田9-9-9' } : {}));
    expect(codes(auditDatasetDiff(dataset(ward(10)), dataset(relocated)))).toEqual([
      'warn:FACILITY_ADDRESS_CHANGED:f0',
      'warn:FACILITY_POSITION_JUMPED:f0',
    ]);

    // 空白の有無など表記の違いだけでは所在地変更とみなさず、1500m超の移動は error にする
    const prevCosmetic = ward(10, (i) => (i === 0 ? { address: '大阪市北区石町2-1-7' } : {}));
    const currCosmetic = ward(10, (i) => (i === 0 ? { address: '大阪市北区石町 2-1-7', lat: 34.72 } : {}));
    expect(codes(auditDatasetDiff(dataset(prevCosmetic), dataset(currCosmetic)))).toEqual(['error:FACILITY_POSITION_JUMPED:f0']);
  });
});

describe('住所検索で照合する施設（selectFacilitiesForGeocodeCheck）', () => {
  const ids = (fs: Facility[]) => fs.map((f) => f.id);
  const before = [facility('a', { address: '大阪市北区梅田1-1-1' }), facility('b', { address: '大阪市北区梅田1-2-1' })];

  it('前回のデータがなければ照合しない。--verify-coords なら全施設', () => {
    expect(selectFacilitiesForGeocodeCheck(null, dataset(before), false)).toEqual([]);
    expect(ids(selectFacilitiesForGeocodeCheck(null, dataset(before), true))).toEqual(['a', 'b']);
    expect(ids(selectFacilitiesForGeocodeCheck(dataset(before), dataset(before), true))).toEqual(['a', 'b']);
  });

  it('変わらない施設は照合せず、新しい施設・所在地が変わった施設・200m以上動いた施設を照合する', () => {
    const after = [
      before[0],
      // 書き方の違いだけなら照合しない
      facility('b', { address: '大阪市北区梅田1丁目2番1号' }),
      facility('c'),
    ];
    expect(ids(selectFacilitiesForGeocodeCheck(dataset(before), dataset(after), false))).toEqual(['c']);

    const moved = [facility('a', { address: '大阪市北区梅田1-1-1', lat: 34.703 }), before[1]];
    expect(ids(selectFacilitiesForGeocodeCheck(dataset(before), dataset(moved), false))).toEqual(['a']);
  });

  it('PR #87: 南堀江園の所在地が新町園のものに上書きされたら照合する', () => {
    const minamihorie = kigyo('nishi-kigyo-14', {
      ward: 'nishi',
      wardName: '西区',
      address: '大阪市西区南堀江3-7-12 エムテック南堀江1階',
      lat: 34.67026,
      lng: 135.48865,
    });
    const overwritten = { ...minamihorie, address: '大阪市西区新町1-19-3 サンライズ新町ビル1・2F' };
    expect(ids(selectFacilitiesForGeocodeCheck(dataset([minamihorie]), dataset([overwritten]), false))).toEqual([
      'nishi-kigyo-14',
    ]);
  });

  it('前回のビルドで照合に失敗した施設は、所在地が変わっていなくても再試行の対象にする', () => {
    const line = formatAuditFinding({
      severity: 'warn',
      code: 'GEOCODE_CROSSCHECK_FAILED',
      wardName: '北区',
      facilityId: 'a',
      message: 'A保育園（分園）（a）の所在地を照合のために住所検索できなかった: 住所検索に失敗 (503): 大阪市北区梅田1-1-1',
    });
    const retryIds = failedGeocodeFacilityIds([line, '[北区] [LIST_UNMATCHED] 施設一覧に見つからない: B']);
    expect([...retryIds]).toEqual(['a']);
    expect(ids(selectFacilitiesForGeocodeCheck(dataset(before), dataset(before), false, retryIds))).toEqual(['a']);
  });
});

describe('所在地の住所検索結果と座標の照合（auditCoordinateAddressMatches）', () => {
  const caches = new Map([['kita', { '大阪市北区梅田1-1-1': { lat: 34.7, lng: 135.5 } }]]);
  const at = (lat: number) => [facility('a', { address: '大阪市北区梅田1-1-1 ビル2階', lat })];

  it('500m以内なら何も出さず、500mを超えたら warn、1500mを超えたら error', () => {
    expect(auditCoordinateAddressMatches(at(34.7044), caches)).toEqual([]);
    expect(codes(auditCoordinateAddressMatches(at(34.7046), caches))).toEqual(['warn:ADDRESS_COORDINATE_MISMATCH:a']);
    expect(codes(auditCoordinateAddressMatches(at(34.7134), caches))).toEqual(['warn:ADDRESS_COORDINATE_MISMATCH:a']);
    expect(codes(auditCoordinateAddressMatches(at(34.7136), caches))).toEqual(['error:ADDRESS_COORDINATE_MISMATCH:a']);
  });

  it('住所検索結果がなければ照合しない', () => {
    expect(auditCoordinateAddressMatches(at(34.72), new Map())).toEqual([]);
    expect(auditCoordinateAddressMatches(at(34.72), new Map([['kita', {}]]))).toEqual([]);
  });

  it('PR #87: 南堀江の座標に新町の所在地が付いたら、距離と所在地を添えて warn', () => {
    const overwritten = kigyo('nishi-kigyo-14', {
      ward: 'nishi',
      wardName: '西区',
      name: '企業主導型保育園COCOROHOIKUEN南堀江園',
      address: '大阪市西区新町1-19-3 サンライズ新町ビル1・2F',
      lat: 34.67026,
      lng: 135.48865,
    });
    const shinmachi = new Map([['nishi', { '大阪市西区新町1-19-3': { lat: 34.67891, lng: 135.48865 } }]]);
    const findings = auditCoordinateAddressMatches([overwritten], shinmachi);
    expect(codes(findings)).toEqual(['warn:ADDRESS_COORDINATE_MISMATCH:nishi-kigyo-14']);
    expect(findings[0].message).toBe(
      '企業主導型保育園COCOROHOIKUEN南堀江園（nishi-kigyo-14）の位置が所在地の住所検索結果から 962m 離れている: 大阪市西区新町1-19-3 サンライズ新町ビル1・2F',
    );
  });
});

describe('抽出件数の急減（extractionDropIssues）', () => {
  const counts = (entries: Record<string, number>) => new Map(Object.entries(entries));

  it('前回5件以上の区で2割以上減ったら問題とする', () => {
    expect(extractionDropIssues(counts({ kita: 10, nishi: 4 }), counts({ kita: 8, nishi: 0 }))).toEqual([
      'kita: 抽出件数が 10 → 8 に減った',
    ]);
    expect(extractionDropIssues(counts({ kita: 10 }), counts({ kita: 9 }))).toEqual([]);
  });

  it('全区で0件なら前回がなくても問題とする', () => {
    expect(extractionDropIssues(counts({}), counts({ kita: 0 }))).toEqual(['全区で抽出件数が0件']);
    expect(extractionDropIssues(counts({}), counts({ kita: 3 }))).toEqual([]);
  });
});

describe('コミット済みの公開データ', () => {
  it('src/data/facilities.json に error の不整合がない', async () => {
    const data = parseJson(await readFile(path.resolve('src/data/facilities.json'), 'utf8'), 'facilities.json');
    expect(
      auditDatasetInvariants(data)
        .filter((f) => f.severity === 'error')
        .map(formatAuditFinding),
    ).toEqual([]);
  });

  it('src/data/facilities.json の座標が data/<区>/geocode-cache.json の住所検索結果と 1500m 以上ずれていない', async () => {
    const data = parseJson(await readFile(path.resolve('src/data/facilities.json'), 'utf8'), 'facilities.json');
    const caches = new Map(
      await Promise.all(
        WARDS.map(async (w) => {
          const file = path.resolve('data', w.id, 'geocode-cache.json');
          const cache = existsSync(file) ? parseJson(await readFile(file, 'utf8'), 'geocode-cache.json') : {};
          return [w.id, cache] as const;
        }),
      ),
    );
    expect(
      auditCoordinateAddressMatches(data.facilities, caches)
        .filter((f) => f.severity === 'error')
        .map(formatAuditFinding),
    ).toEqual([]);
  });
});
