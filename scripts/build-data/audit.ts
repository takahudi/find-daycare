// 公開データ（facilities.json）の検査。build-data.ts が書き出す前に呼び、error があれば書き出さない。
// 前回のデータとの比較（auditDatasetDiff）は、取得元の様式変更で施設や詳細情報がまとめて落ちたことを捉える。
import type { Dataset, Facility } from '../../src/schema.ts';
import { distanceMeters } from '../../src/lib/geo.ts';
import { geocodeQuery } from './geocode.ts';
import { DETAIL_TYPES } from './licensed.ts';
import { addressKey, comparableAddressKey } from './text.ts';

type AuditSeverity = 'error' | 'warn';
export type AuditCode =
  // データ全体の検査（auditDatasetInvariants）
  | 'FACILITY_TYPE_DETAIL_MISMATCH'
  | 'DUPLICATE_SOURCE_DETAIL'
  | 'ADDRESS_WARD_MISMATCH'
  | 'CHOME_COORDINATE_OUTLIER'
  | 'POSTAL_CODE_WARD_MISMATCH'
  | 'VACANCY_EXCEEDS_CAPACITY'
  | 'PDF_WITHOUT_HOURS'
  | 'KIGYO_VACANCY_WITHOUT_DETAIL'
  // 前回のデータとの比較（auditDatasetDiff）
  | 'WARD_FACILITY_COUNT_DROP'
  | 'WARD_VACANCIES_WIPED'
  | 'WARD_DETAIL_REGRESSION_SPIKE'
  | 'FACILITY_DETAIL_REGRESSION'
  | 'FACILITY_ADDRESS_CHANGED'
  | 'FACILITY_POSITION_JUMPED'
  // 所在地の住所検索結果と座標の照合（auditCoordinateAddressMatches）
  | 'ADDRESS_COORDINATE_MISMATCH'
  | 'GEOCODE_CROSSCHECK_FAILED'
  // 一次情報の対応付け（licensed.ts・kigyo.ts・reconcile.ts・ward.ts）
  | 'LIST_UNMATCHED'
  | 'PDF_LINK_MISSING'
  | 'DETAIL_HOURS_MISSING'
  | 'CSV_ID_DUPLICATE'
  | 'LICENSED_ADDRESS_MISMATCH'
  | 'KIGYO_MISSING_DETAIL'
  | 'KIGYO_ADDRESS_OVER_PHONE'
  | 'KIGYO_PHONE_MISMATCH'
  | 'KIGYO_PHONE_MATCH_ADDRESS_MISMATCH'
  | 'VACANCY_CSV_MISMATCH'
  | 'VACANCY_ROW_MISSING_IN_CSV'
  | 'ORPHAN_SUPPLEMENT_KEY';

export interface AuditFinding {
  severity: AuditSeverity;
  code: AuditCode;
  wardName: string;
  facilityId?: string;
  message: string;
}

export const formatAuditFinding = (finding: AuditFinding) => `[${finding.wardName}] [${finding.code}] ${finding.message}`;

/**
 * 区の外の所在地を正しいものとして載せている施設（仮園舎など）。解消したら外す
 * miyakojima-23102: 大阪市立毛馬保育所は建替えの間、旭区赤川2-16-9 の仮園舎で保育している
 */
const OTHER_WARD_ADDRESS = new Set(['miyakojima-23102']);

/** 各区の郵便番号の上3桁（日本郵便の大阪市の郵便番号） */
const WARD_POSTAL_PREFIXES: Record<string, readonly string[]> = {
  北区: ['530', '531'],
  都島区: ['534'],
  福島区: ['553'],
  此花区: ['554'],
  中央区: ['540', '541', '542'],
  西区: ['550'],
  港区: ['552'],
  大正区: ['551'],
  天王寺区: ['543'],
  浪速区: ['556'],
  西淀川区: ['555'],
  淀川区: ['532'],
  東淀川区: ['533'],
  東成区: ['537'],
  生野区: ['544'],
  旭区: ['535'],
  城東区: ['536'],
  鶴見区: ['538'],
  阿倍野区: ['545'],
  住之江区: ['559'],
  住吉区: ['558'],
  東住吉区: ['546'],
  平野区: ['547'],
  西成区: ['557'],
};

const CHOME_OUTLIER_METERS = 800;
const POSITION_WARN_METERS = 200;
const POSITION_ERROR_METERS = 1500;
const GEOCODE_WARN_METERS = 500;
const GEOCODE_ERROR_METERS = 1500;
const DETAIL_FIELDS = ['capacity', 'hours', 'operator', 'postalCode', 'infoPdfUrl'] as const;

const inOwnWard = (f: Facility) => f.address.startsWith(`大阪市${f.wardName}`);
const fullAddress = (s: string) => s.normalize('NFKC').replace(/\s+/g, '');
const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
};
const sumVacancies = (fs: readonly Facility[]) => fs.flatMap((f) => f.vacancies).reduce<number>((a, v) => a + (v ?? 0), 0);

function groupBy<T>(items: readonly T[], key: (item: T) => string | undefined) {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const k = key(item);
    if (k !== undefined) groups.set(k, [...(groups.get(k) ?? []), item]);
  }
  return groups;
}

/** 同じ資料（PDF・PDFのページ）を2施設が指していないか。前回の PR #87 のような取り違えで属性が上書きされるのを捉える */
function duplicateSourceFindings(facilities: readonly Facility[]): AuditFinding[] {
  const findings: AuditFinding[] = [];
  for (const [url, group] of groupBy(facilities, (f) => f.infoPdfUrl ?? undefined)) {
    for (const [i, a] of group.entries()) {
      for (const b of group.slice(i + 1)) {
        const legitimate =
          a.facilityType === 'kigyo'
            ? fullAddress(a.address) !== fullAddress(b.address)
            : // 昼間と夜間の保育所は同じPDFを共有する（北区の 13101・13102）
              addressKey(a.address, a.wardName) === addressKey(b.address, b.wardName) && /夜間/.test(a.name + b.name);
        if (legitimate) continue;
        findings.push({
          severity: 'error',
          code: 'DUPLICATE_SOURCE_DETAIL',
          wardName: b.wardName,
          facilityId: b.id,
          message: `${a.id}「${a.name}」と ${b.id}「${b.name}」が同じ資料を参照: ${url}`,
        });
      }
    }
  }
  return findings;
}

function chomeOutlierFindings(facilities: readonly Facility[]): AuditFinding[] {
  const groups = groupBy(facilities.filter(inOwnWard), (f) => {
    const chome = addressKey(f.address, f.wardName)?.match(/^\D+\d+/)?.[0];
    return chome && `${f.wardName}${chome}`;
  });
  const findings: AuditFinding[] = [];
  for (const [chome, group] of groups) {
    if (group.length < 2) continue;
    const center = { lat: median(group.map((f) => f.lat)), lng: median(group.map((f) => f.lng)) };
    for (const f of group) {
      const d = distanceMeters(center, f);
      if (d > CHOME_OUTLIER_METERS)
        findings.push({
          severity: 'warn',
          code: 'CHOME_COORDINATE_OUTLIER',
          wardName: f.wardName,
          facilityId: f.id,
          message: `${f.name}（${f.id}）の位置が ${chome} の他の施設の中央から ${Math.round(d)}m 離れている: ${f.address}`,
        });
    }
  }
  return findings;
}

function facilityFindings(f: Facility): AuditFinding[] {
  const findings: AuditFinding[] = [];
  const add = (severity: AuditSeverity, code: AuditCode, message: string) =>
    findings.push({ severity, code, wardName: f.wardName, facilityId: f.id, message: `${f.name}（${f.id}）: ${message}` });

  if (f.facilityType === 'kigyo') {
    if (f.detailType !== null)
      add('error', 'FACILITY_TYPE_DETAIL_MISMATCH', `企業主導型に施設一覧の種別「${f.detailType}」がある`);
  } else if (f.detailType !== null && !DETAIL_TYPES[f.facilityType].test(f.detailType)) {
    add('error', 'FACILITY_TYPE_DETAIL_MISMATCH', `分類 ${f.facilityType} に施設一覧の種別「${f.detailType}」は当たらない`);
  }

  const ownWard = inOwnWard(f);
  if (!ownWard && !OTHER_WARD_ADDRESS.has(f.id))
    add('error', 'ADDRESS_WARD_MISMATCH', `所在地が大阪市${f.wardName}で始まらない: ${f.address}`);
  const prefixes = WARD_POSTAL_PREFIXES[f.wardName];
  if (!prefixes) throw new Error(`郵便番号の表に区がない: ${f.wardName}`);
  if (ownWard && f.postalCode && !prefixes.includes(f.postalCode.slice(0, 3)))
    add(
      'warn',
      'POSTAL_CODE_WARD_MISMATCH',
      `郵便番号 ${f.postalCode} は${f.wardName}（${prefixes.join('・')}）のものではない: ${f.address}`,
    );

  const vacancyTotal = f.vacancies.reduce<number>((a, v) => a + (v ?? 0), 0);
  if (!f.sharedVacancy && f.capacity && vacancyTotal > f.capacity.total)
    add('warn', 'VACANCY_EXCEEDS_CAPACITY', `空き人数の合計 ${vacancyTotal} 人が定員 ${f.capacity.total} 人を超える`);
  if (f.facilityType !== 'kigyo' && f.infoPdfUrl !== null && f.hours === null)
    add('warn', 'PDF_WITHOUT_HOURS', `施設基本情報PDFがあるのに開所時間がない: ${f.infoPdfUrl}`);
  if (f.facilityType === 'kigyo' && f.infoPdfUrl === null && f.vacancies.some((v) => v !== null))
    add('warn', 'KIGYO_VACANCY_WITHOUT_DETAIL', '空き人数はあるが市の認可外保育施設一覧と対応付いていない');
  return findings;
}

/** 1回分のデータだけで確かめられる不整合 */
export function auditDatasetInvariants(dataset: Dataset): AuditFinding[] {
  return [
    ...dataset.facilities.flatMap(facilityFindings),
    ...duplicateSourceFindings(dataset.facilities),
    ...chomeOutlierFindings(dataset.facilities),
  ];
}

/** 前回のデータからの退行。施設数・空き人数・詳細情報がまとめて落ちたら error にする */
export function auditDatasetDiff(previous: Dataset, current: Dataset): AuditFinding[] {
  const findings: AuditFinding[] = [];
  const currentById = new Map(current.facilities.map((f) => [f.id, f]));
  const currentByWard = groupBy(current.facilities, (f) => f.ward);

  for (const [wardId, prevFacilities] of groupBy(previous.facilities, (f) => f.ward)) {
    const wardName = prevFacilities[0].wardName;
    const currFacilities = currentByWard.get(wardId) ?? [];
    const drop = prevFacilities.length - currFacilities.length;
    if (drop >= 5 || (drop >= 3 && drop / prevFacilities.length >= 0.1))
      findings.push({
        severity: 'error',
        code: 'WARD_FACILITY_COUNT_DROP',
        wardName,
        message: `施設数が ${prevFacilities.length} → ${currFacilities.length} に減った`,
      });
    const prevVacancies = sumVacancies(prevFacilities);
    if (prevVacancies > 0 && sumVacancies(currFacilities) === 0)
      findings.push({
        severity: 'error',
        code: 'WARD_VACANCIES_WIPED',
        wardName,
        message: `区の空き人数の合計が ${prevVacancies} → 0 になった`,
      });

    const regressedIds: string[] = [];
    for (const prev of prevFacilities) {
      const curr = currentById.get(prev.id);
      if (!curr) continue;
      const add = (severity: AuditSeverity, code: AuditCode, message: string) =>
        findings.push({ severity, code, wardName, facilityId: prev.id, message: `${curr.name}（${prev.id}）: ${message}` });

      const regressed = DETAIL_FIELDS.filter((k) => prev[k] !== null && curr[k] === null);
      if (regressed.length) add('warn', 'FACILITY_DETAIL_REGRESSION', `前回あった ${regressed.join('・')} がなくなった`);
      if (regressed.includes('capacity') || regressed.includes('hours')) regressedIds.push(prev.id);

      const [prevKey, currKey] = [comparableAddressKey(prev.address, wardName), comparableAddressKey(curr.address, wardName)];
      const addressChanged = prevKey !== currKey;
      if (addressChanged) add('warn', 'FACILITY_ADDRESS_CHANGED', `所在地が変わった: ${prev.address} → ${curr.address}`);
      const moved = distanceMeters(prev, curr);
      if (moved > POSITION_ERROR_METERS && !addressChanged)
        add('error', 'FACILITY_POSITION_JUMPED', `所在地は同じなのに位置が ${Math.round(moved)}m 動いた: ${curr.address}`);
      else if (moved > POSITION_WARN_METERS)
        add('warn', 'FACILITY_POSITION_JUMPED', `位置が ${Math.round(moved)}m 動いた: ${curr.address}`);
    }
    if (regressedIds.length >= 3)
      findings.push({
        severity: 'error',
        code: 'WARD_DETAIL_REGRESSION_SPIKE',
        wardName,
        message: `定員または開所時間が ${regressedIds.length} 施設で同時になくなった: ${regressedIds.join(', ')}`,
      });
  }
  return findings;
}

/** 前回の build-warnings.txt で住所検索に失敗した施設 ID（次のビルドで再試行する） */
export function failedGeocodeFacilityIds(warnings: readonly string[]): Set<string> {
  const ids = new Set<string>();
  for (const line of warnings) {
    const id = line.match(
      /^\[[^\]]+\] \[GEOCODE_CROSSCHECK_FAILED\] .*（([^）]+)）の所在地を照合のために住所検索できなかった:/,
    )?.[1];
    if (id) ids.add(id);
  }
  return ids;
}

/**
 * 住所検索で座標を照合する施設。新しい施設・前回から所在地が変わったか位置が動いた施設・前回照合に失敗した施設だけにして、
 * 変わらない再ビルドでは国土地理院に問い合わせない。前回のデータがなければ（初回）照合しない
 */
export function selectFacilitiesForGeocodeCheck(
  previous: Dataset | null,
  current: Dataset,
  verifyAll: boolean,
  retryIds: ReadonlySet<string> = new Set(),
): Facility[] {
  if (verifyAll) return current.facilities;
  if (!previous) return current.facilities.filter((f) => retryIds.has(f.id));
  const previousById = new Map(previous.facilities.map((f) => [f.id, f]));
  return current.facilities.filter((f) => {
    if (retryIds.has(f.id)) return true;
    const prev = previousById.get(f.id);
    return (
      !prev ||
      comparableAddressKey(prev.address, f.wardName) !== comparableAddressKey(f.address, f.wardName) ||
      distanceMeters(prev, f) > POSITION_WARN_METERS
    );
  });
}

/**
 * 所在地の住所検索結果（geocode-cache.json）と施設の座標の距離。PR #87 のように所在地だけ別施設のものに上書きされたのを捉える
 * 国土地理院は番地まで分からない住所に丁目の代表点を返すので、500m までは許す
 */
export function auditCoordinateAddressMatches(
  facilities: readonly Facility[],
  cachesByWard: ReadonlyMap<string, Readonly<Record<string, { lat: number; lng: number }>>>,
): AuditFinding[] {
  return facilities.flatMap((f): AuditFinding[] => {
    const geocoded = cachesByWard.get(f.ward)?.[geocodeQuery(f.address)];
    if (!geocoded) return [];
    const d = distanceMeters(f, geocoded);
    if (d <= GEOCODE_WARN_METERS) return [];
    return [
      {
        severity: d > GEOCODE_ERROR_METERS ? 'error' : 'warn',
        code: 'ADDRESS_COORDINATE_MISMATCH',
        wardName: f.wardName,
        facilityId: f.id,
        message: `${f.name}（${f.id}）の位置が所在地の住所検索結果から ${Math.round(d)}m 離れている: ${f.address}`,
      },
    ];
  });
}

/**
 * 抽出結果の件数の急減（PDFの様式変更などで読めなくなった）を捉える。区ごとの前回件数と今回件数を比べ、問題を返す
 * 全区で0件、または前回5件以上の区で2割以上減ったら問題とする
 */
export function extractionDropIssues(previous: ReadonlyMap<string, number>, next: ReadonlyMap<string, number>): string[] {
  const total = [...next.values()].reduce((a, n) => a + n, 0);
  if (total === 0) return ['全区で抽出件数が0件'];
  return [...previous].flatMap(([ward, prev]) => {
    const curr = next.get(ward) ?? 0;
    return prev >= 5 && (prev - curr) / prev >= 0.2 ? [`${ward}: 抽出件数が ${prev} → ${curr} に減った`] : [];
  });
}
